import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { deepScan, isRunning, startScan } from '@/lib/scanjob';
import { mockProvider } from '@/lib/search/mock';
import { getFindings } from '@/lib/scans';
import { exposureScore } from '@/lib/scoring';
import type { Finding, SearchQuery, SourceEvent, SourceInfo } from '@/lib/search/types';
import { captureEmails, insertFinding, insertScan, q, q1 } from '../helpers';

// SEARCH_PROVIDER=mock (tests/setup/register.mjs), so getSearchProvider() returns this very object: each test swaps in a
// scripted search. isMock is switched off where the deep scan must run (it skips the mock on purpose).
const original = { searchPerson: mockProvider.searchPerson, isMock: mockProvider.isMock };
afterEach(() => {
  mockProvider.searchPerson = original.searchPerson;
  (mockProvider as any).isMock = original.isMock;
  (globalThis as any).__alerts?.clear();
});

type Step = SourceEvent | (() => Promise<unknown>);
let queries: SearchQuery[] = [];
function script(steps: Step[]) {
  queries = [];
  mockProvider.searchPerson = async function* (query: SearchQuery) {
    queries.push(query);
    for (const s of steps) {
      if (typeof s === 'function') await s();
      else yield s;
    }
  };
}
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}
const src = (id: string): SourceInfo => ({ id, name: id.toUpperCase(), domain: `${id}.example` });
let n = 0;
const fnd = (over: Partial<Finding> = {}): Finding => ({ id: `f${++n}`, candidateId: null, category: 'social', sourceName: 'S', sourceDomain: `d${n}.example`, title: `Title ${n}`, surprise: 0.5, ...over });
const job = (id: string) => (globalThis as any).__scanJobs.get(id) as Promise<void> | undefined;
async function waitFor<T>(fn: () => Promise<T | null | undefined | false>, ms = 5000): Promise<T> {
  const until = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > until) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe('startScan / run', () => {
  test('stores partial results while the search is still running, then finishes with the score of what it stored', async () => {
    const gate = deferred();
    const first = fnd({ candidateId: 'c1', category: 'broker', sourceDomain: 'spokeo.com', confidence: 'sure' });
    const second = fnd({ candidateId: 'c1', category: 'old_account', confidence: 'sure' });
    script([
      { type: 'plan', sources: [src('a'), src('b')] },
      { type: 'source_start', source: src('a') },
      { type: 'finding', finding: first },
      { type: 'candidate', candidate: { id: 'c1', name: 'Jane Doe', headline: 'Nurse', sources: ['spokeo.com'] } },
      { type: 'source_done', source: src('a'), hits: 1 },
      () => gate.promise,
      { type: 'source_start', source: src('b') },
      { type: 'finding', finding: second },
      { type: 'source_done', source: src('b'), hits: 1 },
      { type: 'done' },
    ]);
    const scan = await insertScan({ name: 'Jane Doe', status: 'created' });
    startScan(scan as any);
    assert.equal(isRunning(scan.id), true);

    // Mid-scan: the first finding, its person and source are already in the database for the scan screen to show.
    const mid = await waitFor(async () => {
      const s = await q1('select * from scans where id = $1', [scan.id]);
      return s?.progress_done === 1 ? s : null;
    });
    assert.equal(mid.status, 'scanning');
    assert.equal(mid.progress_total, 2);
    assert.equal(mid.score, null);
    assert.deepEqual((await q('select id from findings where scan_id = $1', [scan.id])).map((r) => r.id), [`${scan.id}_${first.id}`]);
    assert.equal((await q('select id from candidates where scan_id = $1', [scan.id])).length, 1);
    const sources = await q('select source_id, status, hits from scan_sources where scan_id = $1 order by seq', [scan.id]);
    assert.deepEqual(sources.map((r) => [r.source_id, r.status]), [['a', 'done'], ['b', 'queued']]);
    assert.equal(isRunning(scan.id), true);

    gate.resolve();
    await job(scan.id);
    assert.equal(isRunning(scan.id), false);

    const done = (await q1('select * from scans where id = $1', [scan.id]))!;
    assert.equal(done.status, 'done');
    assert.equal(done.progress_done, 2);
    assert.equal(done.progress_total, 2);
    assert.equal(done.chosen_candidate_id, 'c1'); // the only person is chosen before the scan counts as done
    assert.ok(done.completed_at);
    const stored = await getFindings(done as any);
    assert.equal(stored.length, 2);
    assert.equal(done.score, exposureScore(stored));
    assert.equal(done.score, 42); // broker (8) + old account (6) = weight 14
  });
});

describe('startScan / run: failures, people, coverage', () => {
  test('a search that throws marks the scan failed ("error"), stops revealing and frees the job', async () => {
    script([
      { type: 'plan', sources: [src('a'), src('b')] },
      { type: 'finding', finding: fnd() },
      () => Promise.reject(new Error('boom')),
    ]);
    const scan = await insertScan({ status: 'created' });
    startScan(scan as any);
    await job(scan.id);
    const s = (await q1('select * from scans where id = $1', [scan.id]))!;
    assert.equal(s.status, 'failed');
    assert.equal(s.fail_reason, 'error');
    assert.equal(s.completed_at, null);
    assert.equal(isRunning(scan.id), false);
  });

  test('SEARCH_UNAVAILABLE is recorded as "busy" and the operator is alerted once', async () => {
    const sent = captureEmails();
    script([() => Promise.reject(new Error('SEARCH_UNAVAILABLE'))]);
    const a = await insertScan({ status: 'created' });
    startScan(a as any);
    await job(a.id);
    const b = await insertScan({ status: 'created' });
    startScan(b as any);
    await job(b.id);
    for (const id of [a.id, b.id]) {
      const s = (await q1('select status, fail_reason from scans where id = $1', [id]))!;
      assert.deepEqual([s.status, s.fail_reason], ['failed', 'busy']);
    }
    const alerts = sent.filter((m) => m.subject.includes('Search is failing'));
    assert.equal(alerts.length, 1, 'at most one alert an hour per kind');
    assert.equal(alerts[0].to, 'support@test.local');
  });

  test('a second startScan for a running scan does not start a second search', async () => {
    const gate = deferred();
    script([() => gate.promise, { type: 'done' }]);
    const scan = await insertScan({ status: 'created' });
    startScan(scan as any);
    const first = job(scan.id);
    startScan(scan as any);
    assert.equal(job(scan.id), first);
    gate.resolve();
    await first;
    assert.equal(queries.length, 1);
  });

  test('nothing found: score 0, done, and no person chosen', async () => {
    script([{ type: 'plan', sources: [src('a')] }, { type: 'source_done', source: src('a'), hits: 0 }, { type: 'done' }]);
    const scan = await insertScan({ status: 'created' });
    startScan(scan as any);
    await job(scan.id);
    const s = (await q1('select * from scans where id = $1', [scan.id]))!;
    assert.equal(s.status, 'done');
    assert.equal(s.score, 0);
    assert.equal(s.chosen_candidate_id, null);
    assert.equal(s.progress_done, 1);
  });

  test('a re-run starts from scratch: old findings, people and sources are removed', async () => {
    const scan = await insertScan({ status: 'failed' });
    await insertFinding(scan.id, { id: `${scan.id}_old` });
    await q(`insert into candidates (scan_id, id, name, sources) values ($1, 'old', 'Old', '[]'::jsonb)`, [scan.id]);
    script([{ type: 'finding', finding: fnd({ id: 'fresh' }) }, { type: 'done' }]);
    startScan(scan as any);
    await job(scan.id);
    assert.deepEqual((await q('select id from findings where scan_id = $1', [scan.id])).map((r) => r.id), [`${scan.id}_fresh`]);
    assert.equal((await q('select 1 from candidates where scan_id = $1', [scan.id])).length, 0);
  });

  test('passes name, city and extra to the search', async () => {
    script([{ type: 'done' }]);
    const scan = await insertScan({ status: 'created', name: 'Ann Lee', city: 'Tartu', extra: 'nurse' });
    startScan(scan as any);
    await job(scan.id);
    assert.deepEqual(queries[0], { name: 'Ann Lee', city: 'Tartu', extra: 'nurse' });
  });

  test('a finding re-sent with its person attached is stored once, with the person', async () => {
    const f = fnd({ id: 'same', candidateId: null });
    script([
      { type: 'finding', finding: f },
      { type: 'candidate', candidate: { id: 'c9', name: 'X Y', sources: [] } },
      { type: 'finding', finding: { ...f, candidateId: 'c9' } },
      { type: 'done' },
    ]);
    const scan = await insertScan({ status: 'created' });
    startScan(scan as any);
    await job(scan.id);
    const rows = await q('select id, candidate_id from findings where scan_id = $1', [scan.id]);
    assert.deepEqual(rows.map((r) => [r.id, r.candidate_id]), [[`${scan.id}_same`, 'c9']]);
  });

  test('a directory entry ("coverage") does not count as a finding in the scan_complete event', async () => {
    script([
      { type: 'finding', finding: fnd({ signal: 'coverage', category: 'broker' }) },
      { type: 'finding', finding: fnd({ category: 'social' }) },
      { type: 'done' },
    ]);
    const scan = await insertScan({ status: 'created' });
    startScan(scan as any);
    await job(scan.id);
    const ev = (await q1(`select props from events where scan_id = $1 and name = 'scan_complete'`, [scan.id]))!;
    assert.equal(ev.props.findings, 1);
  });

  test('a retried scan that asked to be told emails the link once it is ready, then clears the flag', async () => {
    const sent = captureEmails();
    script([{ type: 'done' }]);
    const scan = await insertScan({ status: 'failed', notify_ready: true, contact_email: 'qa-ready@example.com' });
    startScan(scan as any);
    await job(scan.id);
    const mine = sent.filter((m) => m.to === 'qa-ready@example.com');
    assert.equal(mine.length, 1);
    assert.match(mine[0].subject, /are ready$/);
    assert.match(mine[0].html, /http:\/\/test\.local\/r\//);
    assert.equal((await q1('select notify_ready from scans where id = $1', [scan.id]))!.notify_ready, false);
  });
});

describe('deepScan', () => {
  const deepScript = (steps: Step[]) => {
    script(steps);
    (mockProvider as any).isMock = false;
  };

  test('adds only new findings: dedupes against stored rows by url and by domain+title, and within the run', async () => {
    const scan = await insertScan({ status: 'done', chosen_candidate_id: 'c1' });
    await q(`insert into candidates (scan_id, id, name, headline, location, sources) values ($1,'c1','Jane','Nurse','Tartu','[]'::jsonb)`, [scan.id]);
    await insertFinding(scan.id, { id: `${scan.id}_a`, source_domain: 'a.example', title: 'Known', url: 'https://a.example/1', category: 'social', candidate_id: null });
    deepScript([
      { type: 'candidate', candidate: { id: 'p1', name: 'Jane', headline: 'Nurse', location: 'Tartu', sources: [] } },
      { type: 'candidate', candidate: { id: 'p2', name: 'Jane', headline: 'Chef', location: 'Tallinn', sources: [] } },
      { type: 'finding', finding: fnd({ id: 'dupTitle', sourceDomain: 'a.example', title: 'Known', url: 'https://a.example/other' }) },
      { type: 'finding', finding: fnd({ id: 'dupUrl', sourceDomain: 'b.example', title: 'Other title', url: 'https://a.example/1' }) },
      { type: 'finding', finding: fnd({ id: 'new1', sourceDomain: 'c.example', title: 'New', url: 'https://c.example/x', category: 'old_account' }) },
      { type: 'finding', finding: fnd({ id: 'new1again', sourceDomain: 'c.example', title: 'New', category: 'old_account' }) },
      { type: 'finding', finding: fnd({ id: 'mine', candidateId: 'p1', sourceDomain: 'd.example', title: 'Mine', category: 'mention' }) },
      { type: 'finding', finding: fnd({ id: 'theirs', candidateId: 'p2', sourceDomain: 'e.example', title: 'Someone else', category: 'broker' }) },
      { type: 'done' },
    ]);
    await deepScan(scan as any);
    const rows = await q('select id, candidate_id from findings where scan_id = $1 order by id', [scan.id]);
    assert.deepEqual(rows.map((r) => [r.id, r.candidate_id]), [
      [`${scan.id}_a`, null],
      [`${scan.id}_dmine`, 'c1'], // the matching person's finding, filed under the chosen candidate
      [`${scan.id}_dnew1`, null],
    ]);
    assert.equal(queries[0].deep, true);
    const s = (await q1('select * from scans where id = $1', [scan.id]))!;
    assert.ok(s.deep_scanned_at);
    assert.equal(s.score, exposureScore(await getFindings(s as any)));
    const ev = (await q1(`select props from events where scan_id = $1 and name = 'deep_scan'`, [scan.id]))!;
    assert.equal(ev.props.added, 2);
  });

  test('a real listing replaces the "could be listed" directory entry for that site', async () => {
    const scan = await insertScan({ status: 'done' });
    await insertFinding(scan.id, { id: `${scan.id}_cov`, source_domain: 'spokeo.com', title: 'Spokeo', category: 'broker', signal: 'coverage' });
    deepScript([{ type: 'finding', finding: fnd({ id: 'listing', sourceDomain: 'spokeo.com', title: 'Jane Doe in Tartu', category: 'broker' }) }, { type: 'done' }]);
    await deepScan(scan as any);
    assert.deepEqual((await q('select id from findings where scan_id = $1', [scan.id])).map((r) => r.id), [`${scan.id}_dlisting`]);
  });

  test('merges images, keeps only real photos, at most 24', async () => {
    const scan = await insertScan({ status: 'done', discovered_images: JSON.stringify(['https://photos.example/a.jpg']) });
    const urls = Array.from({ length: 30 }, (_, i) => `https://photos.example/p${i}.jpg`);
    deepScript([{ type: 'images', urls: ['https://photos.example/a.jpg', 'https://x.example/favicon.png', ...urls] }, { type: 'done' }]);
    await deepScan(scan as any);
    const imgs = (await q1('select discovered_images from scans where id = $1', [scan.id]))!.discovered_images;
    assert.equal(imgs.length, 24);
    assert.equal(imgs[0], 'https://photos.example/a.jpg');
    assert.ok(!imgs.some((u: string) => u.includes('favicon')));
  });

  test('runs once: a scan already deep-scanned is left alone', async () => {
    const scan = await insertScan({ status: 'done', deep_scanned_at: new Date().toISOString() });
    deepScript([{ type: 'finding', finding: fnd() }, { type: 'done' }]);
    await deepScan(scan as any);
    assert.equal(queries.length, 0);
  });

  test('skips the mock provider', async () => {
    const scan = await insertScan({ status: 'done' });
    script([{ type: 'finding', finding: fnd() }, { type: 'done' }]);
    await deepScan(scan as any);
    assert.equal(queries.length, 0);
    assert.equal((await q1('select deep_scanned_at from scans where id = $1', [scan.id]))!.deep_scanned_at, null);
  });

  test('never throws: a failing search alerts the operator and leaves the report as it was', async () => {
    const sent = captureEmails();
    const scan = await insertScan({ status: 'done', score: 33 });
    await insertFinding(scan.id);
    deepScript([() => Promise.reject(new Error('down'))]);
    await deepScan(scan as any);
    const s = (await q1('select score, deep_scanned_at from scans where id = $1', [scan.id]))!;
    assert.equal(s.score, 33);
    assert.equal(s.deep_scanned_at, null);
    assert.equal((await q('select 1 from findings where scan_id = $1', [scan.id])).length, 1);
    assert.ok(sent.some((m) => m.subject.includes('A paid deep scan failed')));
  });

  test('is capped at 45 seconds: a search that hangs is given up on at 45s, not before', async (t) => {
    const sent = captureEmails();
    const scan = await insertScan({ status: 'done', score: 12 });
    deepScript([() => new Promise(() => {})]); // never answers
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let settled = false;
    const p = deepScan(scan as any).then(() => (settled = true));
    await new Promise((r) => setImmediate(r));
    t.mock.timers.tick(44_999);
    await new Promise((r) => setImmediate(r));
    assert.equal(settled, false, 'still waiting just before 45s');
    t.mock.timers.tick(1);
    t.mock.timers.reset();
    await p;
    assert.equal(settled, true);
    const s = (await q1('select score, deep_scanned_at from scans where id = $1', [scan.id]))!;
    assert.equal(s.score, 12);
    assert.equal(s.deep_scanned_at, null);
    const alert = sent.find((m) => m.subject.includes('A paid deep scan failed'));
    assert.ok(alert);
    assert.match(alert.html, /deep scan timed out/);
  });
});
