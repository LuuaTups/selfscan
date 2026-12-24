// lib/search/limits.ts: Retry-After, exponential cooldowns with a single probe, and the short-lived cache of identical questions.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Cooldowns, retryAfterMs, TtlCache } from '@/lib/search/limits';

describe('retryAfterMs', () => {
  test('seconds, an HTTP date, nothing, garbage; capped at a day', () => {
    const now = Date.parse('2026-12-24T10:00:00Z');
    assert.equal(retryAfterMs('120', now), 120_000);
    assert.equal(retryAfterMs(' 0 ', now), 0);
    assert.equal(retryAfterMs('Thu, 24 Dec 2026 10:05:00 GMT', now), 300_000);
    assert.equal(retryAfterMs('Thu, 24 Dec 2026 09:00:00 GMT', now), 0); // in the past
    assert.equal(retryAfterMs(null, now), null);
    assert.equal(retryAfterMs('', now), null);
    assert.equal(retryAfterMs('soon', now), null);
    assert.equal(retryAfterMs('999999999', now), 24 * 3600_000);
  });
});

describe('Cooldowns', () => {
  const clock = () => {
    let t = 1_000_000;
    return { now: () => t, add: (ms: number) => (t += ms) };
  };

  test('each refusal in a row doubles the wait up to the max; an answer resets it', () => {
    const c = clock();
    const cd = new Cooldowns({ s: { base: 1000, max: 5000 } }, c.now);
    assert.ok(cd.open('s'));
    assert.equal(cd.refuse('s'), 1000);
    assert.ok(!cd.open('s'));
    c.add(1000);
    assert.ok(cd.open('s'));
    assert.equal(cd.refuse('s'), 2000);
    assert.equal(cd.refuse('s'), 4000);
    assert.equal(cd.refuse('s'), 5000); // capped
    c.add(5000);
    cd.ok('s');
    assert.equal(cd.refuse('s'), 1000); // starts over
  });

  test('a Retry-After longer than the backoff wins, a shorter one does not shorten it', () => {
    const c = clock();
    const cd = new Cooldowns({ s: { base: 1000, max: 5000 } }, c.now);
    assert.equal(cd.refuse('s', 60_000), 60_000);
    assert.equal(cd.waitFor('s'), 60_000);
    assert.equal(cd.refuse('s', 10), 2000);
  });

  test('after a refusal only one probe goes out at a time; the others keep away until it answers', () => {
    const c = clock();
    const cd = new Cooldowns({ s: { base: 1000, max: 5000 } }, c.now);
    assert.equal(cd.begin('s'), false); // never refused: not a probe, and nothing is held back
    assert.ok(cd.open('s'));
    cd.refuse('s');
    c.add(1000);
    assert.ok(cd.open('s'));
    assert.equal(cd.begin('s'), true);
    assert.ok(!cd.open('s')); // the probe is out
    cd.done('s'); // it timed out: nothing learnt, the next may try
    assert.ok(cd.open('s'));
    cd.begin('s');
    cd.ok('s');
    assert.ok(cd.open('s'));
    assert.equal(cd.begin('s'), false);
  });

  test('services are independent', () => {
    const c = clock();
    const cd = new Cooldowns({ a: { base: 1000, max: 1000 }, b: { base: 1000, max: 1000 } }, c.now);
    cd.refuse('a');
    assert.ok(!cd.open('a'));
    assert.ok(cd.open('b'));
    cd.reset();
    assert.ok(cd.open('a'));
  });
});

describe('TtlCache', () => {
  test('kept for its ttl, then asked again; the oldest go first when full', async () => {
    let t = 0;
    const cache = new TtlCache<number>(2, () => t);
    let calls = 0;
    const make = async () => ++calls;
    assert.equal(await cache.once('a', () => 100, make), 1);
    assert.equal(await cache.once('a', () => 100, make), 1);
    t = 101;
    assert.equal(await cache.once('a', () => 100, make), 2);
    cache.set('b', 9, 100);
    cache.set('c', 8, 100);
    assert.equal(cache.size, 2);
    assert.equal(cache.get('a'), undefined); // pushed out
    assert.equal(cache.get('c'), 8);
  });

  test('the same question asked while the first is on its way shares its answer', async () => {
    const cache = new TtlCache<string>();
    let calls = 0;
    let release!: (v: string) => void;
    const make = () => {
      calls++;
      return new Promise<string>((r) => (release = r));
    };
    const a = cache.once('q', () => 1000, make);
    const b = cache.once('q', () => 1000, make);
    release('answer');
    assert.deepEqual(await Promise.all([a, b]), ['answer', 'answer']);
    assert.equal(calls, 1);
  });

  test('failures are never kept, and a ttl of 0 keeps nothing', async () => {
    const cache = new TtlCache<string>();
    let calls = 0;
    await assert.rejects(cache.once('q', () => 1000, async () => { calls++; throw new Error('429'); }));
    assert.equal(await cache.once('q', () => 1000, async () => { calls++; return 'ok'; }), 'ok');
    assert.equal(calls, 2);
    await cache.once('z', () => 0, async () => 'x');
    assert.equal(cache.get('z'), undefined);
  });
});
