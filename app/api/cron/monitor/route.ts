import { NextResponse } from 'next/server';
import { q } from '@/lib/db';
import { cronAuthorized } from '@/lib/cron';
import { getSearchProvider } from '@/lib/search';
import { sendEmail } from '@/lib/email';
import { BRAND } from '@/lib/config';
import { isCoverage, isPossible } from '@/lib/scoring';
import { dropCoveredDirectories } from '@/lib/scans';
import { magicLink } from '@/lib/magic';
import { namesMatch } from '@/lib/namematch';
import { annualRenewalNotices } from '@/lib/renewals';

/** Opt-outs take days to a few weeks, so a removed item only counts as "back" after this long. */
const REMOVAL_GRACE_DAYS = 30;

/** Not paused from the cancel flow. */
const RUNNING = '(x.paused_until is null or x.paused_until <= now())';

// Monitoring: re-runs the search for subscribers and adds genuinely new results to their report.
//   Plus (alerts): every day, with an email alert when something new appears.
//   Basic (monthly or yearly): the monthly refresh the plan promises ("refreshed monthly"), email only if something new appears.
// Nothing for a paused plan until the pause is over. Run daily.
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const renewalNotices = await annualRenewalNotices().catch(() => 0);
  const rows = await q<{ scan_id: string; name: string; city: string | null; extra: string | null; email: string | null; chosen: string | null; payer: string | null; plus: boolean; user_id: string }>(
    `select distinct s.id as scan_id, s.name, s.city, s.extra, u.email, s.chosen_candidate_id as chosen, u.name as payer, u.id as user_id,
            exists (select 1 from subscriptions x where x.user_id = u.id and x.sku in ('plus','plus_year') and x.status in ('active','trialing') and ${RUNNING}) as plus
       from scans s join users u on u.id = s.user_id
      where exists (select 1 from subscriptions x where x.user_id = u.id and x.sku in ('plus','plus_year') and x.status in ('active','trialing') and ${RUNNING})
         or (exists (select 1 from subscriptions x where x.user_id = u.id and x.sku in ('basic','basic_year') and x.status in ('active','trialing') and ${RUNNING})
             and coalesce(s.refreshed_at, s.created_at) < now() - interval '30 days')
      limit 500`,
  );
  const targets = rows.filter((r) => namesMatch(r.name, r.payer));
  const provider = getSearchProvider();
  let alerts = 0;
  for (const t of targets) {
    const stored = await q<{ id: string; k: string; url: string | null; fixed: boolean; overdue: boolean }>(
      `select id, source_domain || '|' || title as k, url, fixed_at is not null as fixed, coalesce(fixed_at < now() - ($2 || ' days')::interval, false) as overdue
         from findings where scan_id = $1`,
      [t.scan_id, String(REMOVAL_GRACE_DAYS)],
    );
    const known = new Set(stored.map((r) => r.k));
    const fresh: { title: string; source: string }[] = [];
    const back: { source: string }[] = [];
    for await (const ev of provider.searchPerson({ name: t.name, city: t.city ?? undefined, extra: t.extra ?? undefined })) {
      if (ev.type !== 'finding' || (t.chosen && ev.finding.candidateId && ev.finding.candidateId !== t.chosen)) continue;
      const f = ev.finding;
      if (isPossible(f) || isCoverage(f)) continue; // never an alert about someone who may only share their name, or about a site they could be on
      const k = `${f.sourceDomain}|${f.title}`;
      if (known.has(k)) {
        // Marked as removed long enough ago, and it's public again: reopen it in the report and tell them.
        const same = stored.filter((r) => r.k === k);
        const hit = same.find((r) => r.url === (f.url ?? null)) ?? (same.length && same.every((r) => r.fixed) ? same[0] : null);
        if (hit?.fixed && hit.overdue) {
          hit.fixed = false;
          await q('update findings set fixed_at = null where id = $1', [hit.id]);
          back.push({ source: f.sourceName });
        }
        continue;
      }
      known.add(k);
      await q(
        `insert into findings (id, scan_id, candidate_id, category, source_name, source_domain, title, snippet, url, surprise, confidence, signal)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) on conflict (id) do nothing`,
        [`${t.scan_id}_m${Date.now()}_${fresh.length}`, t.scan_id, f.candidateId, f.category, f.sourceName, f.sourceDomain, f.title, f.snippet ?? null, f.url ?? null, f.surprise, f.confidence ?? null, f.signal ?? null],
      );
      fresh.push({ title: f.title, source: f.sourceName });
    }
    if (fresh.length) await dropCoveredDirectories(t.scan_id);
    await q('update scans set refreshed_at = now() where id = $1', [t.scan_id]);
    if ((fresh.length || back.length) && t.email) {
      const results = (n: number) => `${n} result${n > 1 ? 's' : ''}`;
      const news = [fresh.length ? `${fresh.length} new result${fresh.length > 1 ? 's' : ''}` : '', back.length ? `${results(back.length)} showing again` : ''].filter(Boolean).join(', ');
      const sites = (list: { source: string }[]) => [...new Set(list.map((f) => f.source))].join(', ');
      await sendEmail(
        t.email,
        t.plus ? `${BRAND} alert: ${news}` : `Your monthly ${BRAND} refresh: ${news}`,
        [
          fresh.length ? `<p>We found ${fresh.length} new public result${fresh.length > 1 ? 's' : ''} about you on ${sites(fresh)}.</p>` : '',
          back.length ? `<p>${results(back.length)} you marked as removed ${back.length > 1 ? 'are' : 'is'} showing up in search again: ${sites(back)}. We reopened ${back.length > 1 ? 'them' : 'it'} in your fix plan.</p>` : '',
          `<p><a href="${await magicLink(t.scan_id, 'report', t.user_id)}">Open your report</a></p>`,
        ].join(''),
      );
      alerts++;
    }
  }
  return NextResponse.json({ checked: targets.length, alerts, renewalNotices });
}
