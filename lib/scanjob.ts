import 'server-only';
import { createHash } from 'node:crypto';
import { q, q1 } from './db';
import { getSearchProvider } from './search';
import { autoChooseCandidate, chooseCandidate, dropCoveredDirectories, getFindings, parseImages, type ScanRow } from './scans';
import { exposureScore, isCoverage } from './scoring';
import type { Candidate, Finding } from './search/types';
import { track } from './track';

// Runs a scan in the background and writes every event to the DB as it happens.
// The SSE endpoint tails the DB, so refreshes/reconnects never restart or fake the scan.
// (Long-running Node server assumed. On serverless, move this into a queue worker.)

const g = globalThis as unknown as { __scanJobs?: Map<string, Promise<void>> };
const jobs = (g.__scanJobs ??= new Map());

export function isRunning(scanId: string) {
  return jobs.has(scanId);
}

export function startScan(scan: ScanRow) {
  if (jobs.has(scan.id)) return;
  const job = run(scan)
    .catch(async (e) => {
      console.error('[scan] failed', scan.id, e);
      const busy = String(e?.message) === 'SEARCH_UNAVAILABLE';
      await q(`update scans set status = 'failed', fail_reason = $2 where id = $1`, [scan.id, busy ? 'busy' : 'error']);
      if (busy) {
        const { adminAlert } = await import('./alert');
        await adminAlert('Search is failing', 'Every search backend failed (out of credits or down). Scans are failing — top up Tavily or add EXA_API_KEY. Failed scans with an email are retried automatically.');
      }
    })
    .finally(() => jobs.delete(scan.id));
  jobs.set(scan.id, job);
}

const PACE_MIN_MS = 700;
const PACE_MAX_MS = 1100;

/**
 * The pause after a source reports back. Groups of sources finish all at once; this spreads them out so each real result
 * can be followed (35 to 46 sources: about 30 to 45 seconds). It changes neither which queries run nor their order: they
 * are already under way. Same scan and source, same pause. MOCK_SPEED divides it, as in lib/search/mock.ts.
 */
function paceMs(scanId: string, sourceId: string, index: number): number {
  const n = createHash('sha256').update(`${scanId}:${sourceId}:${index}`).digest().readUInt32BE(0);
  const speed = Math.max(0.1, Number(process.env.MOCK_SPEED) || 1);
  return (PACE_MIN_MS + (n % (PACE_MAX_MS - PACE_MIN_MS + 1))) / speed;
}

async function run(scan: ScanRow) {
  const provider = getSearchProvider();
  // Fresh start (also cleans up a run that died mid-way, e.g. server restart).
  await q('delete from scan_sources where scan_id = $1', [scan.id]);
  await q('delete from candidates where scan_id = $1', [scan.id]);
  await q('delete from findings where scan_id = $1', [scan.id]);
  await q(`update scans set status = 'scanning', provider = $2, progress_done = 0, progress_total = 0, discovered_images = '[]', deep_scanned_at = null, chosen_candidate_id = null, score = null where id = $1`, [scan.id, provider.id]);

  const started = Date.now();
  let seq = 0;
  let reported = 0;
  /** Without the directories nothing was matched on. */
  const found = new Set<string>();

  // Source rows are marked done one at a time at the paced rhythm (paceMs) by this second loop. Everything else (findings,
  // people, photos) is written the moment the search yields it, so the scan screen shows what is already found while the
  // source list is still being revealed. The pause used to sit in the loop below, where it held back every later finding too.
  const reveals: { id: string; hits: number }[] = [];
  let wake: (() => void) | null = null;
  let ended = false;
  const nudge = () => {
    wake?.();
    wake = null;
  };
  const revealer = (async () => {
    for (;;) {
      const next = reveals.shift();
      if (!next) {
        if (ended) return;
        await new Promise<void>((r) => (wake = r));
        continue;
      }
      await q(`update scan_sources set status = 'done', hits = $3 where scan_id = $1 and source_id = $2`, [scan.id, next.id, next.hits]);
      await q(
        `update scans set progress_done = (select count(*) from scan_sources where scan_id = $1 and status = 'done') where id = $1`,
        [scan.id],
      );
      await new Promise((r) => setTimeout(r, paceMs(scan.id, next.id, reported++)));
    }
  })();
  // Awaited after the search; a failed write must not be an unhandled rejection before that.
  revealer.catch(() => {});

  try {
    for await (const ev of provider.searchPerson({ name: scan.name, city: scan.city ?? undefined, extra: scan.extra ?? undefined })) {
      switch (ev.type) {
        case 'plan':
          for (const s of ev.sources) {
            await q(
              `insert into scan_sources (scan_id, source_id, name, domain, status, seq) values ($1,$2,$3,$4,'queued',$5) on conflict do nothing`,
              [scan.id, s.id, s.name, s.domain, seq++],
            );
          }
          await q('update scans set progress_total = $2 where id = $1', [scan.id, ev.sources.length]);
          break;
        case 'source_start':
          await q(
            `insert into scan_sources (scan_id, source_id, name, domain, status, seq) values ($1,$2,$3,$4,'checking',$5)
             on conflict (scan_id, source_id) do update set status = 'checking'`,
            [scan.id, ev.source.id, ev.source.name, ev.source.domain, seq++],
          );
          break;
        case 'source_done':
          // Revealed at the paced rhythm by the loop above; the search goes on being read meanwhile.
          reveals.push({ id: ev.source.id, hits: ev.hits });
          nudge();
          break;
        case 'candidate':
          await q(
            `insert into candidates (scan_id, id, name, location, headline, photo_url, sources) values ($1,$2,$3,$4,$5,$6,$7::jsonb)
             on conflict (scan_id, id) do update set sources = excluded.sources, location = excluded.location, headline = excluded.headline`,
            [scan.id, ev.candidate.id, ev.candidate.name, ev.candidate.location ?? null, ev.candidate.headline ?? null, ev.candidate.photoUrl ?? null, JSON.stringify(ev.candidate.sources)],
          );
          break;
        case 'finding': {
          const f = ev.finding;
          await q(
            `insert into findings (id, scan_id, candidate_id, category, source_name, source_domain, title, snippet, url, surprise, confidence, signal)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) on conflict (id) do update set candidate_id = excluded.candidate_id`,
            [`${scan.id}_${f.id}`, scan.id, f.candidateId, f.category, f.sourceName, f.sourceDomain, f.title, f.snippet ?? null, f.url ?? null, f.surprise, f.confidence ?? null, f.signal ?? null],
          );
          if (!isCoverage(f)) found.add(f.id);
          break;
        }
        case 'images':
          await q('update scans set discovered_images = $2::jsonb where id = $1', [scan.id, JSON.stringify(parseImages(ev.urls))]);
          break;
        case 'done':
          break;
      }
    }
  } catch (e) {
    reveals.length = 0; // the scan failed: no more rows are revealed
    throw e;
  } finally {
    ended = true;
    nudge();
  }
  // Every source row is revealed before the scan counts as done, as before.
  await revealer;

  // Candidates the provider announced only via findings still need a row.
  await q(
    `insert into candidates (scan_id, id, name) select distinct scan_id, candidate_id, $2 from findings
      where scan_id = $1 and candidate_id is not null on conflict do nothing`,
    [scan.id, scan.name],
  );
  const cands = await q<{ id: string }>('select id from candidates where scan_id = $1', [scan.id]);
  // Several people: the strongest profile is chosen here, before the scan counts as done, so every way in lands on the results.
  const fresh = cands.length ? await q1<ScanRow>('select * from scans where id = $1', [scan.id]) : null;
  if (fresh && cands.length === 1) await chooseCandidate(fresh, cands[0].id);
  else if (fresh) await autoChooseCandidate(fresh);
  if (cands.length === 0) await q('update scans set score = 0 where id = $1', [scan.id]);

  await q(`update scans set status = 'done', fail_reason = null, completed_at = now(), progress_done = progress_total where id = $1`, [scan.id]);
  // A scan that failed while search was down and was retried: tell them it's ready.
  if (scan.notify_ready && scan.contact_email) {
    const { magicLink, sendEmail, savedEmail } = await import('./email');
    const mail = savedEmail(scan.name, await magicLink(scan.id));
    await sendEmail(scan.contact_email, `Your ${mail.subject.replace(/^Your /, '')} are ready`, mail.html).catch(() => false);
    await q('update scans set notify_ready = false where id = $1', [scan.id]);
  }
  await track('scan_complete', { visitorId: scan.visitor_id, scanId: scan.id }, {
    findings: found.size,
    candidates: cands.length,
    seconds: Math.round((Date.now() - started) / 1000),
  });
}

/** Well inside the settle lease (2 minutes), so a slow search never holds up a paid report. */
const DEEP_LIMIT_MS = 45_000;
const MAX_STORED_IMAGES = 24;

/**
 * The Deep Archive & Image Scan the checkout sells: runs once, right after the payment, and adds what it finds to the
 * report. Never throws: if search is down the report opens with what is there (a paid plan is never refunded automatically).
 */
export async function deepScan(scan: ScanRow): Promise<void> {
  if (scan.deep_scanned_at) return;
  const provider = getSearchProvider();
  if (provider.isMock) return; // it would only invent the same results again
  try {
    const found = new Map<string, Finding>();
    const people: Candidate[] = [];
    let images: string[] = [];
    const collect = (async () => {
      for await (const ev of provider.searchPerson({ name: scan.name, city: scan.city ?? undefined, extra: scan.extra ?? undefined, deep: true })) {
        if (ev.type === 'finding') found.set(ev.finding.id, ev.finding); // re-sent at the end with the person attached
        else if (ev.type === 'candidate') people.push(ev.candidate);
        else if (ev.type === 'images') images = ev.urls;
      }
    })();
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([collect, new Promise((_, rej) => (timer = setTimeout(() => rej(new Error('deep scan timed out')), DEEP_LIMIT_MS)))]).finally(() => clearTimeout(timer));

    // Candidate ids are numbered per run. With several people, only the one with the same headline and location is the chosen one.
    const chosen = scan.chosen_candidate_id && scan.chosen_candidate_id !== 'none' ? scan.chosen_candidate_id : null;
    const me = chosen ? await q1<{ headline: string | null; location: string | null }>('select headline, location from candidates where scan_id = $1 and id = $2', [scan.id, chosen]) : null;
    const same = people.length === 1 ? people[0] : me?.headline ? people.find((p) => p.headline === me.headline && (p.location ?? null) === me.location) : undefined;
    const mine = [...found.values()].filter((f) => f.candidateId === null || (chosen && f.candidateId === same?.id));

    const key = (domain: string, title: string) => `${domain}|${title}`;
    const stored = await q<{ source_domain: string; title: string; url: string | null }>('select source_domain, title, url from findings where scan_id = $1', [scan.id]);
    const known = new Set(stored.flatMap((r) => [r.url ?? '', key(r.source_domain, r.title)]));
    let added = 0;
    for (const f of mine) {
      const k = key(f.sourceDomain, f.title);
      if (known.has(k) || (f.url && known.has(f.url))) continue;
      known.add(k);
      if (f.url) known.add(f.url);
      await q(
        `insert into findings (id, scan_id, candidate_id, category, source_name, source_domain, title, snippet, url, surprise, confidence, signal)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) on conflict (id) do nothing`,
        [`${scan.id}_d${f.id}`, scan.id, f.candidateId ? chosen : null, f.category, f.sourceName, f.sourceDomain, f.title, f.snippet ?? null, f.url ?? null, f.surprise, f.confidence ?? null, f.signal ?? null],
      );
      if (!isCoverage(f)) added++;
    }
    await dropCoveredDirectories(scan.id);
    const all = parseImages([...parseImages(scan.discovered_images), ...parseImages(images)]).slice(0, MAX_STORED_IMAGES);
    await q('update scans set discovered_images = $2::jsonb, score = $3, deep_scanned_at = now() where id = $1', [scan.id, JSON.stringify(all), exposureScore(await getFindings(scan))]);
    await track('deep_scan', { visitorId: scan.visitor_id, scanId: scan.id }, { added, images: all.length });
  } catch (e) {
    console.error('[deep scan]', scan.id, String(e));
    const { adminAlert } = await import('./alert');
    await adminAlert('A paid deep scan failed', `Scan ${scan.id}: ${String(e)}. The report was opened with the first scan's results.`).catch(() => {});
  }
}
