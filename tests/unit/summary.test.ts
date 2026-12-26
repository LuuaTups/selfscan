import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { tally, type Tally } from '@/lib/outcome';
import { hero, matchedParts, partsLine, stats, unlockLabel, breakdown } from '@/app/s/[id]/results/summary';
import type { Finding } from '@/lib/search/types';

let n = 0;
const f = (over: Partial<Finding> = {}): Finding => ({ id: `f${++n}`, candidateId: null, category: 'social', sourceName: 'Src', sourceDomain: `src${n}.example`, title: 'A page', surprise: 0.5, confidence: 'sure', ...over });
const dirs = (k: number) => Array.from({ length: k }, () => f({ signal: 'coverage', category: 'broker' }));

describe('conversion copy (conv_copy_v1)', () => {
  const t: Tally = tally(
    [
      f({ category: 'social' }),
      f({ category: 'old_account' }),
      f({ category: 'old_account', signal: 'password_breach' }), // a breach: counted as a leak, never as an open account
      f({ category: 'broker' }),
      f({ category: 'mention' }),
      f({ category: 'mention' }),
    ],
    dirs(6),
    2,
  );

  test('matchedParts: non-overlapping kinds that add up to what was found, empty kinds left out', () => {
    const parts = matchedParts(t);
    assert.deepEqual(parts.map((p) => [p.n, p.one]), [[2, 'photo'], [2, 'account'], [1, 'leak'], [1, 'broker record'], [2, 'page']]);
    // photos are extra; the rest is exactly the findings
    assert.equal(parts.filter((p) => p.one !== 'photo').reduce((a, p) => a + p.n, 0), t.found);
  });

  test('partsLine joins the first kinds with "&"', () => {
    assert.equal(partsLine(matchedParts(t)), '2 photos, 2 accounts & 1 leak');
    assert.equal(partsLine(matchedParts(t), 1), '2 photos');
    assert.equal(partsLine([]), '');
  });

  test('unlockLabel: curiosity names what is sealed; with nothing matched both arms read the same', () => {
    assert.equal(unlockLabel(t, 'control'), 'Unlock full report');
    // three or more kinds: one total, so the button fits two lines on a 390px phone
    assert.equal(unlockLabel(t, 'curiosity'), 'Reveal all 8 matches');
    // one or two kinds: named in full
    const few = tally([f({ category: 'social' })], dirs(6), 2);
    assert.equal(matchedParts(few).length, 2);
    assert.equal(unlockLabel(few, 'curiosity'), `Reveal ${partsLine(matchedParts(few))}`);
    assert.equal(unlockLabel(few, 'curiosity'), 'Reveal 2 photos & 1 account');
    const empty = tally([], dirs(6), 0);
    assert.equal(unlockLabel(empty, 'curiosity'), 'Unlock full report');
  });

  test('hero: curiosity headline carries the counts; the "old" intent counts open accounts only', () => {
    const h = hero(t, null, null, true, 'old', 'curiosity');
    assert.match(h.title, /^Your search matched 2 photos, 2 accounts & 1 leak\.$/);
    assert.match(h.line, /^2 old account traces still lead back to you\./);
    const c = hero(t, null, null, true, 'old', 'control');
    assert.equal(c.title, '2 old account traces still lead back to you.');
  });

  test('no match at all: the directories are "to check", never results found', () => {
    const empty = tally([], dirs(6), 0);
    const h = hero(empty, null, null, true);
    assert.equal(h.title, '6 people-search sites could still list you.');
    const st = stats(empty, 40);
    assert.ok(!st.some((s) => /found/.test(s.label)), JSON.stringify(st));
    assert.deepEqual(st[0], { n: 6, label: 'brokers to check', tone: 'silver' });
    assert.equal(breakdown(empty), '6 broker sites to rule out');
  });
});
