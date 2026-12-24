import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WEIGHT,
  archetype,
  confirmed,
  countByCategory,
  exposureScore,
  isBreach,
  isCoverage,
  isPossible,
  matched,
  removable,
  scoreOfWeight,
  severity,
  topSurprising,
  weightOf,
} from '@/lib/scoring';
import type { Finding } from '@/lib/search/types';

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

describe('signal predicates', () => {
  test('coverage, breach and possible are told apart', () => {
    assert.equal(isCoverage({ signal: 'coverage' }), true);
    assert.equal(isCoverage({ signal: 'breach' }), false);
    assert.equal(isCoverage({}), false);
    assert.equal(isBreach({ signal: 'breach' }), true);
    assert.equal(isBreach({ signal: 'password_breach' }), true);
    assert.equal(isBreach({ signal: 'coverage' }), false);
    assert.equal(isBreach({}), false);
    assert.equal(isPossible({ confidence: 'possible' }), true);
    assert.equal(isPossible({ confidence: 'likely' }), false);
    assert.equal(isPossible({}), false);
  });
});

describe('matched / confirmed / removable', () => {
  const sure = f({ confidence: 'sure', category: 'broker' });
  const legacy = f({ category: 'broker' }); // from before confidence was recorded: passed the strict match
  const possible = f({ confidence: 'possible', category: 'broker' });
  const coverage = f({ signal: 'coverage', category: 'broker' });
  const breach = f({ signal: 'breach', category: 'old_account', confidence: 'sure' });
  const social = f({ confidence: 'likely', category: 'social' });
  const all = [sure, legacy, possible, coverage, breach, social];

  test('matched drops only the directories (coverage)', () => {
    assert.deepEqual(matched(all), [sure, legacy, possible, breach, social]);
  });

  test('confirmed drops directories and possible matches, keeps legacy rows without a confidence', () => {
    assert.deepEqual(confirmed(all), [sure, legacy, breach, social]);
  });

  test('removable = confirmed broker listings only', () => {
    assert.deepEqual(removable(all), [sure, legacy]);
  });

  test('do not mutate the input', () => {
    const copy = [...all];
    matched(all);
    confirmed(all);
    assert.deepEqual(all, copy);
  });
});

describe('weightOf', () => {
  test('category weights', () => {
    for (const [cat, w] of Object.entries(WEIGHT)) assert.equal(weightOf(f({ category: cat as Finding['category'] })), w);
  });
  test('a possible match counts half', () => {
    assert.equal(weightOf(f({ category: 'broker', confidence: 'possible' })), WEIGHT.broker / 2);
    assert.equal(weightOf(f({ category: 'social', confidence: 'possible' })), WEIGHT.social / 2);
  });
  test('breaches weigh more than any page, a password breach most', () => {
    assert.equal(weightOf(f({ signal: 'breach' })), 14);
    assert.equal(weightOf(f({ signal: 'password_breach' })), 18);
    // the signal wins over the category and the confidence
    assert.equal(weightOf(f({ signal: 'password_breach', category: 'mention', confidence: 'possible' })), 18);
  });
  test('a directory to rule out weighs 1 whatever its category', () => {
    assert.equal(weightOf(f({ signal: 'coverage', category: 'broker' })), 1);
  });
});

describe('exposureScore / scoreOfWeight', () => {
  test('nothing found is 0', () => {
    assert.equal(exposureScore([]), 0);
    assert.equal(scoreOfWeight(0), 0);
  });
  test('the six directories alone score 21 (low), not a scary number', () => {
    const dirs = Array.from({ length: 6 }, () => f({ signal: 'coverage', category: 'broker' }));
    assert.equal(exposureScore(dirs), 21);
    assert.equal(severity(exposureScore(dirs)), 'low');
  });
  test('known values', () => {
    assert.equal(exposureScore([f({ signal: 'password_breach' })]), 51);
    assert.equal(exposureScore([f({ signal: 'breach' })]), 42);
    assert.equal(exposureScore(Array.from({ length: 5 }, () => f({ category: 'broker' }))), 78);
    assert.equal(exposureScore([f({ category: 'broker', confidence: 'possible' })]), 15);
  });
  test('is the score of the summed weights (the browser computes it from weights)', () => {
    const list = [f({ category: 'broker' }), f({ signal: 'breach' }), f({ category: 'photo', confidence: 'possible' }), f({ signal: 'coverage' })];
    assert.equal(exposureScore(list), scoreOfWeight(list.reduce((a, x) => a + weightOf(x), 0)));
  });
  test('monotonic and capped at 96: no scan says 100', () => {
    let prev = -1;
    for (let w = 0; w <= 400; w += 0.5) {
      const s = scoreOfWeight(w);
      assert.ok(s >= prev, `score fell at weight ${w}`);
      assert.ok(s >= 0 && s <= 96);
      prev = s;
    }
    assert.equal(scoreOfWeight(1e6), 96);
    assert.equal(exposureScore(Array.from({ length: 200 }, () => f({ signal: 'password_breach' }))), 96);
  });
  test('negative weight is clamped to 0', () => {
    assert.equal(scoreOfWeight(-50), 0);
  });
  test('order of findings does not matter', () => {
    const list = [f({ category: 'broker' }), f({ signal: 'breach' }), f({ category: 'social' })];
    assert.equal(exposureScore(list), exposureScore([...list].reverse()));
  });
});

describe('severity', () => {
  test('crimson from 60, amber from 35, emerald below', () => {
    assert.equal(severity(0), 'low');
    assert.equal(severity(34), 'low');
    assert.equal(severity(35), 'medium');
    assert.equal(severity(59), 'medium');
    assert.equal(severity(60), 'high');
    assert.equal(severity(96), 'high');
  });
});

describe('countByCategory', () => {
  test('counts every category, zero for absent ones', () => {
    const list = [f({ category: 'broker' }), f({ category: 'broker' }), f({ category: 'photo' }), f({ category: 'social' })];
    assert.deepEqual(countByCategory(list), { social: 1, mention: 0, photo: 1, old_account: 0, broker: 2 });
  });
  test('empty input', () => {
    assert.deepEqual(countByCategory([]), { social: 0, mention: 0, photo: 0, old_account: 0, broker: 0 });
  });
});

describe('topSurprising', () => {
  test('most surprising first, from different sources when possible', () => {
    const a = f({ surprise: 0.9, sourceDomain: 'a.com' });
    const a2 = f({ surprise: 0.8, sourceDomain: 'a.com' });
    const b = f({ surprise: 0.3, sourceDomain: 'b.com' });
    assert.deepEqual(topSurprising([b, a2, a]), [a, b]);
  });
  test('falls back to the same source when there is no other', () => {
    const a = f({ surprise: 0.9, sourceDomain: 'a.com' });
    const a2 = f({ surprise: 0.8, sourceDomain: 'a.com' });
    assert.deepEqual(topSurprising([a2, a]), [a, a2]);
  });
  test('n and short lists', () => {
    assert.deepEqual(topSurprising([], 2), []);
    const one = f({ surprise: 0.1 });
    assert.deepEqual(topSurprising([one], 3), [one]);
  });
});

describe('archetype', () => {
  test('labels by score band', () => {
    assert.equal(archetype(0).label, 'The Ghost');
    assert.equal(archetype(19).label, 'The Ghost');
    assert.equal(archetype(20).label, 'The Low Profile');
    assert.equal(archetype(40).label, 'The Half-Hidden');
    assert.equal(archetype(60).label, 'The Easy Find');
    assert.equal(archetype(80).label, 'The Open Book');
  });
});
