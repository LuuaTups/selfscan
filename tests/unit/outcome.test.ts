import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { scanOutcome, tally } from '@/lib/outcome';
import type { Finding } from '@/lib/search/types';
import { insertFinding, insertScan, q, q1 } from '../helpers';

let n = 0;
const f = (over: Partial<Finding> = {}): Finding => ({
  id: `f${++n}`,
  candidateId: null,
  category: 'social',
  sourceName: 'Src',
  sourceDomain: `src${n}.example`,
  title: 'A page',
  surprise: 0.5,
  ...over,
});

describe('tally', () => {
  test('counts every kind once, in the words the pages use', () => {
    const found = [
      f({ category: 'broker', confidence: 'sure' }),
      f({ category: 'broker', confidence: 'possible' }),
      f({ category: 'social', confidence: 'likely' }),
      f({ category: 'old_account', signal: 'password_breach', confidence: 'sure' }),
      f({ category: 'mention', signal: 'breach', confidence: 'sure' }),
      f({ category: 'mention' }),
      f({ category: 'social', sourceDomain: 'reddit.com', url: 'https://reddit.com/r/x/comments/1' }), // forum thread
      f({ category: 'old_account', sourceDomain: 'web.archive.org' }), // archived page
      f({ category: 'photo' }),
    ];
    const dirs = [f({ signal: 'coverage', category: 'broker' }), f({ signal: 'coverage', category: 'broker' })];
    const t = tally(found, dirs, 3);
    assert.deepEqual(t, {
      found: 9,
      sure: 8, // all but the possible one
      possible: 1,
      directories: 2,
      images: 3,
      breaches: 2,
      passwords: 1,
      pages: 7,
      brokers: 2,
      accounts: 4, // the social profile, reddit (social), the archive (old_account), the password breach (old_account)
      openAccounts: 3, // the same without the password breach: only open pages
      threads: 3, // the mention page, the reddit thread, the archived page; never a breach
    });
  });

  test('a breach is never counted as a page, broker or thread', () => {
    const t = tally([f({ category: 'broker', signal: 'breach' }), f({ category: 'mention', signal: 'password_breach' })], [], 0);
    assert.equal(t.pages, 0);
    assert.equal(t.brokers, 0);
    assert.equal(t.threads, 0);
    assert.equal(t.breaches, 2);
    assert.equal(t.passwords, 1);
  });

  test('a reddit profile (/user/) is not a thread', () => {
    const t = tally([f({ category: 'social', sourceDomain: 'reddit.com', url: 'https://reddit.com/user/jane' })], [], 0);
    assert.equal(t.threads, 0);
    assert.equal(t.accounts, 1);
  });

  test('empty scan', () => {
    const t = tally([], [], 0);
    assert.equal(t.found, 0);
    assert.equal(t.directories, 0);
    assert.equal(Object.values(t).every((v) => v === 0), true);
  });
});

describe('scanOutcome', () => {
  async function scanWithTwoPeople(over: Record<string, unknown> = {}) {
    const scan = await insertScan({ name: 'Jane Doe', city: 'Austin, TX', ...over });
    await q(`insert into candidates (scan_id, id, name, location, sources) values ($1,'c1','Jane Doe','Austin, TX','["a.com"]'), ($1,'c2','Jane Doe','Denver, CO','["b.com","c.com","d.com"]')`, [scan.id]);
    await insertFinding(scan.id, { id: `${scan.id}_mine`, candidate_id: 'c1', category: 'social', source_domain: 'mine.example' });
    for (let i = 0; i < 4; i++) await insertFinding(scan.id, { id: `${scan.id}_other${i}`, candidate_id: 'c2', category: 'broker', source_domain: `other${i}.example` });
    await insertFinding(scan.id, { id: `${scan.id}_shared`, candidate_id: null, category: 'mention', source_domain: 'shared.example' });
    return scan;
  }

  test('picks the profile in the typed city and never mixes in the other person', async () => {
    const scan = await scanWithTwoPeople();
    const out = await scanOutcome(scan as any);
    assert.equal(out.scan.chosen_candidate_id, 'c1'); // near the city beats more exposure
    assert.deepEqual(out.findings.map((x) => x.id).sort(), [`${scan.id}_mine`, `${scan.id}_shared`].sort());
    assert.equal(out.counts.found, 2);
    // the choice is stored, so every later page sees the same person
    assert.equal((await q1('select chosen_candidate_id from scans where id = $1', [scan.id]))!.chosen_candidate_id, 'c1');
  });

  test('without a city, the profile with the most exposure is chosen', async () => {
    const scan = await scanWithTwoPeople({ city: null });
    const out = await scanOutcome(scan as any);
    assert.equal(out.scan.chosen_candidate_id, 'c2');
    assert.equal(out.counts.brokers, 4);
  });

  test('a choice already made is kept', async () => {
    const scan = await scanWithTwoPeople({ chosen_candidate_id: 'c2' });
    const out = await scanOutcome(scan as any);
    assert.equal(out.scan.chosen_candidate_id, 'c2');
  });

  test('stored directories are kept apart from the findings and not counted as found', async () => {
    const scan = await insertScan({ name: 'qa@example.com' });
    await insertFinding(scan.id, { category: 'broker', signal: 'coverage', source_domain: 'spokeo.com' });
    await insertFinding(scan.id, { category: 'broker', signal: 'coverage', source_domain: 'whitepages.com' });
    await insertFinding(scan.id, { category: 'social' });
    const out = await scanOutcome(scan as any);
    assert.equal(out.findings.length, 1);
    assert.equal(out.directories.length, 2);
    assert.equal(out.counts.found, 1);
    assert.equal(out.counts.directories, 2);
  });

  test('a scan from before directories were stored gets them computed, minus sites with a real listing', async () => {
    const scan = await insertScan({ name: 'qa@example.com' });
    await insertFinding(scan.id, { category: 'broker', source_domain: 'spokeo.com', source_name: 'Spokeo' });
    const out = await scanOutcome(scan as any);
    assert.equal(out.directories.length, 5);
    assert.ok(out.directories.every((d) => d.signal === 'coverage' && d.sourceDomain !== 'spokeo.com'));
    assert.equal(out.counts.brokers, 1);
  });

  test('images: only real photo URLs are counted', async () => {
    const scan = await insertScan({ name: 'qa@example.com', discovered_images: JSON.stringify(['not a url', 'javascript:alert(1)']) });
    const out = await scanOutcome(scan as any);
    assert.deepEqual(out.images, []);
    assert.equal(out.counts.images, 0);
  });
});

describe('scanSnapshot (end of the scanning screen)', () => {
  test('a scan with only directories: 0 found, the directories counted apart, the same numbers as the results page', async () => {
    const { scanSnapshot } = await import('@/lib/scanlive');
    const scan = await insertScan({ name: 'qa-empty@example.com', status: 'done' });
    for (const d of ['spokeo.com', 'whitepages.com', 'radaris.com']) await insertFinding(scan.id, { category: 'broker', signal: 'coverage', source_domain: d });
    const snap = (await scanSnapshot(scan.id))!;
    assert.deepEqual(snap.summary, { found: 0, images: 0, breaches: 0, brokers: 0, directories: 3 });
    assert.equal(snap.hits.length, 0); // a directory is never a hit
    const out = await scanOutcome((await q1('select * from scans where id = $1', [scan.id])) as any);
    assert.equal(out.counts.found, snap.summary!.found);
    assert.equal(out.counts.directories, snap.summary!.directories);
  });
});
