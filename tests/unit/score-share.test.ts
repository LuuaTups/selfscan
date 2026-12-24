// Shareable privacy score: lib/score-shares.ts, POST /api/scans/<id>/score-share, the public /score/<token> page and its OG
// image. The public side must carry numbers only: no email, name, username, source, scan id.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement, isValidElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { directoriesOf, getScoreShare, isShareToken, shareRows, shareTokenFor } from '@/lib/score-shares';
import { exposureScore, scoreOfWeight } from '@/lib/scoring';
import { tally } from '@/lib/outcome';
import { directoryCoverage } from '@/lib/search/signals';
import { POST as shareRoute } from '@/app/api/scans/[id]/score-share/route';
import ScorePage, { generateMetadata } from '@/app/score/[token]/page';
import OgImage from '@/app/score/[token]/opengraph-image';
import { insertFinding, insertScan, jsonRequest, q, q1, setCookies } from '../helpers';

const T = { found: 3, sure: 3, possible: 0, directories: 6, images: 2, breaches: 1, passwords: 1, pages: 2, brokers: 1, accounts: 1, openAccounts: 1, threads: 0 };

/** Every string and number an element tree would draw (the OG image is drawn from exactly these). */
function texts(node: unknown, out: string[] = []): string[] {
  if (node == null || typeof node === 'boolean') return out;
  if (typeof node === 'string' || typeof node === 'number') out.push(String(node));
  else if (Array.isArray(node)) node.forEach((n) => texts(n, out));
  else if (isValidElement(node)) {
    const props = node.props as Record<string, unknown>;
    for (const [k, v] of Object.entries(props)) if (k !== 'children' && typeof v === 'string') out.push(v);
    texts(props.children, out);
  }
  return out;
}

describe('lib/score-shares', () => {
  test('tokens: 16 chars of the id alphabet, random, not derived from the scan id', async () => {
    const a = await shareTokenFor('scan_aaa', 50, T);
    const b = await shareTokenFor('scan_bbb', 50, T);
    assert.ok(isShareToken(a) && isShareToken(b));
    assert.notEqual(a, b);
    assert.ok(!a.includes('aaa'));
    for (const bad of ['', 'short', 'A'.repeat(16), 'l'.repeat(16), '0'.repeat(16), `${a}x`, 42, null, "' or 1=1 --xxxxx"]) assert.equal(isShareToken(bad), false, String(bad));
  });

  test('one token per scan; the first snapshot is kept', async () => {
    const t1 = await shareTokenFor('scan_ccc', 40, T);
    const t2 = await shareTokenFor('scan_ccc', 90, { ...T, found: 99 });
    assert.equal(t1, t2);
    const snap = await getScoreShare(t1);
    assert.deepEqual(snap, { score: 40, found: 3, breaches: 1, images: 2, brokers: 1, accounts: 1, threads: 0, directories: 6 });
  });

  test('two taps at once get the same token', async () => {
    const [a, b] = await Promise.all([shareTokenFor('scan_race', 10, T), shareTokenFor('scan_race', 10, T)]);
    assert.equal(a, b);
    assert.equal((await q('select 1 from score_shares where scan_id = $1', ['scan_race'])).length, 1);
  });

  test('getScoreShare: unknown or malformed token → null, and the snapshot has no scan id', async () => {
    assert.equal(await getScoreShare('abcdefghijkmnopq'), null);
    assert.equal(await getScoreShare('not a token'), null);
    const t = await shareTokenFor('scan_ddd', 5, T);
    assert.ok(!('scan_id' in (await getScoreShare(t))!));
  });

  test('shareRows: zero kinds left out, the found row always there, singular/plural', () => {
    assert.deepEqual(shareRows({ found: 0, breaches: 0, images: 0, brokers: 0, accounts: 0, threads: 0 }), [{ n: 0, label: 'results found' }]);
    assert.deepEqual(shareRows({ found: 1, breaches: 1, images: 0, brokers: 2, accounts: 0, threads: 3 }), [
      { n: 1, label: 'result found' },
      { n: 1, label: 'data breach' },
      { n: 2, label: 'broker listings' },
      { n: 3, label: 'threads & pages' },
    ]);
  });
});

describe('score and counts agree (a score made of directories only is never "0 results found")', () => {
  test('no match: the six directories are the score, and the rows say so', async () => {
    const dirs = directoryCoverage([]);
    assert.equal(dirs.length, 6);
    const score = exposureScore(dirs);
    assert.equal(score, 21);
    const t = tally([], dirs, 0);
    const token = await shareTokenFor('scan_dirs_only', score, t);
    const snap = (await getScoreShare(token))!;
    assert.equal(snap.directories, 6);
    assert.deepEqual(shareRows(snap), [{ n: 6, label: 'broker sites to check' }]);
    const html = renderToStaticMarkup(await ScorePage({ params: Promise.resolve({ token }) }));
    assert.ok(!/results found/.test(html), 'no "0 results found" next to a score of 21');
    assert.match(html, /broker sites to check/);
    await OgImage({ params: Promise.resolve({ token }) });
    const drawn = texts((globalThis as any).__lastOg).join(' | ');
    assert.ok(drawn.includes('broker sites to check') && !drawn.includes('results found'), drawn);
  });

  test('an old snapshot (directories not stored): read back from the score when nothing was found', async () => {
    await q(`insert into score_shares (token, scan_id, score, found) values ('prevsnapshotaaaa', 'scan_old_1', 21, 0)`);
    await q(`insert into score_shares (token, scan_id, score, found) values ('prevsnapshotbbbb', 'scan_old_2', 0, 0)`);
    await q(`insert into score_shares (token, scan_id, score, found, breaches) values ('prevsnapshotcccc', 'scan_old_3', 60, 2, 2)`);
    const a = (await getScoreShare('prevsnapshotaaaa'))!;
    assert.equal(a.directories, 6);
    assert.deepEqual(shareRows(a), [{ n: 6, label: 'broker sites to check' }]);
    assert.deepEqual(shareRows((await getScoreShare('prevsnapshotbbbb'))!), [{ n: 0, label: 'results found' }]);
    const c = (await getScoreShare('prevsnapshotcccc'))!;
    assert.equal(c.directories, 0); // can't be told apart from the matches: not shown rather than guessed
    assert.deepEqual(shareRows(c), [{ n: 2, label: 'results found' }, { n: 2, label: 'data breaches' }]);
  });

  test('directoriesOf inverts the score for every directory count the scan can have', () => {
    for (let n = 1; n <= 30; n++) assert.equal(directoriesOf({ score: scoreOfWeight(n), found: 0 }), n, String(n));
    assert.equal(directoriesOf({ score: 21, found: 1 }), 0);
    assert.equal(directoriesOf({ score: 0, found: 0 }), 0);
  });

  test('with matches, the directories are an extra row after the found kinds; one site is singular', () => {
    assert.deepEqual(shareRows({ found: 2, breaches: 1, images: 0, brokers: 0, accounts: 0, threads: 0, directories: 1 }), [
      { n: 2, label: 'results found' },
      { n: 1, label: 'data breach' },
      { n: 1, label: 'broker site to check' },
    ]);
  });
});

describe('POST /api/scans/<id>/score-share', () => {
  const call = (id: string) => shareRoute(jsonRequest(`http://test.local/api/scans/${id}/score-share`, {}), { params: Promise.resolve({ id }) });

  test('only the owner, only a finished scan', async () => {
    const scan = await insertScan({ visitor_id: 'vis_owner', status: 'done' });
    setCookies({ vid: 'vis_other' });
    assert.equal((await call(scan.id)).status, 404);
    const running = await insertScan({ visitor_id: 'vis_owner', status: 'scanning' });
    setCookies({ vid: 'vis_owner' });
    assert.equal((await call(running.id)).status, 404);
    assert.equal((await call('s_missing')).status, 404);
  });

  test('returns a /score/<token> link without the scan id', async () => {
    const scan = await insertScan({ visitor_id: 'vis_owner2', status: 'done' });
    setCookies({ vid: 'vis_owner2' });
    const res = await call(scan.id);
    assert.equal(res.status, 200);
    const { url } = await res.json();
    assert.match(url, /^http:\/\/test\.local\/score\/[a-km-z2-9]{16}$/);
    assert.ok(!url.includes(scan.id));
  });
});

describe('the public page and the OG image contain no PII', () => {
  const EMAIL = 'jane.secretperson93@example.com';
  async function sharedScan() {
    const scan = await insertScan({ visitor_id: 'vis_pii', status: 'done', name: EMAIL, contact_email: EMAIL, chosen_candidate_id: 'c1' });
    await q(`insert into candidates (scan_id, id, name, location, headline, sources) values ($1,'c1','Jane Secretperson','Tartu','Nurse at Clinic','[]'::jsonb)`, [scan.id]);
    await insertFinding(scan.id, { candidate_id: 'c1', category: 'social', source_domain: 'instagram.com', source_name: 'Instagram', title: 'Jane Secretperson (@janesecret93)', url: 'https://instagram.com/janesecret93', confidence: 'sure' });
    await insertFinding(scan.id, { candidate_id: null, category: 'broker', source_domain: 'spokeo.com', source_name: 'Spokeo', title: 'Jane Secretperson, 33, Tartu', confidence: 'sure' });
    await insertFinding(scan.id, { candidate_id: null, category: 'old_account', source_domain: 'linkedin.com', source_name: 'LinkedIn breach', title: 'LinkedIn data breach', signal: 'password_breach', confidence: 'sure' });
    setCookies({ vid: 'vis_pii' });
    const res = await shareRoute(jsonRequest('http://test.local/x', {}), { params: Promise.resolve({ id: scan.id }) });
    const token = (await res.json()).url.split('/').pop() as string;
    setCookies({}); // the public page is opened by a stranger, without cookies
    return { scan, token };
  }
  const forbidden = (scanId: string) => [EMAIL, 'jane', 'secretperson', 'janesecret93', 'instagram', 'spokeo', 'linkedin', 'tartu', 'nurse', 'clinic', scanId.toLowerCase(), 'vis_pii'];

  test('the page shows the score and counts and nothing that identifies the person', async () => {
    const { scan, token } = await sharedScan();
    const snap = (await getScoreShare(token))!;
    assert.ok(snap.score > 0);
    const html = renderToStaticMarkup(await ScorePage({ params: Promise.resolve({ token }) }));
    assert.ok(html.includes(`>${snap.score}<`), 'shows the score');
    assert.match(html, /Internet exposure score/);
    assert.match(html, /data breach/);
    // The site footer is the same on every page (it links the SEO guides, e.g. "Remove yourself from Spokeo"); everything above it is this share.
    assert.ok(html.includes('<footer'));
    const body = html.slice(0, html.indexOf('<footer')).toLowerCase();
    for (const bad of forbidden(scan.id)) assert.ok(!body.includes(bad), `page must not contain "${bad}"`);
    assert.ok(!html.toLowerCase().includes(EMAIL) && !html.toLowerCase().includes(scan.id.toLowerCase()), 'not in the footer either');
    assert.ok(!/@[a-z0-9-]+\.[a-z]{2,}/i.test(body), 'no email address');
  });

  test('the metadata carries the score only and is not indexed', async () => {
    const { scan, token } = await sharedScan();
    const meta = await generateMetadata({ params: Promise.resolve({ token }) });
    const json = JSON.stringify(meta).toLowerCase();
    for (const bad of forbidden(scan.id)) assert.ok(!json.includes(bad), `metadata must not contain "${bad}"`);
    assert.equal((meta.robots as any).index, false);
    assert.match(String(meta.title), /^Internet exposure score: \d+\/100$/);
  });

  test('the OG image draws the score and counts and nothing that identifies the person', async () => {
    const { scan, token } = await sharedScan();
    const res = await OgImage({ params: Promise.resolve({ token }) });
    assert.equal(res.status, 200);
    const drawn = texts((globalThis as any).__lastOg);
    const all = drawn.join(' | ').toLowerCase();
    const snap = (await getScoreShare(token))!;
    assert.ok(drawn.includes(String(snap.score)));
    assert.ok(all.includes('internet exposure score'));
    for (const bad of forbidden(scan.id)) assert.ok(!all.includes(bad), `image must not contain "${bad}"`);
    assert.ok(!/[a-z0-9._-]+@[a-z0-9-]+\.[a-z]{2,}/i.test(all), 'no email address');
  });

  test('an unknown token: the image is a 404 and the page is notFound()', async () => {
    const res = await OgImage({ params: Promise.resolve({ token: 'abcdefghijkmnopq' }) });
    assert.equal(res.status, 404);
    await assert.rejects(() => ScorePage({ params: Promise.resolve({ token: 'abcdefghijkmnopq' }) }) as Promise<unknown>);
    const meta = await generateMetadata({ params: Promise.resolve({ token: 'nope' }) });
    assert.equal(meta.title, 'Not found');
  });
});
