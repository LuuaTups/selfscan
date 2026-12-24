// Rate limits on the search backends (lib/search/free.ts, lib/search/web.ts): Retry-After is honoured, refusals in a row back
// off further, a cooled-down service gets one probe, identical queries are answered from memory, and the scan falls through to
// the next backend instead of coming back empty.
import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { bingHttp, bingNews, brave, braveHttp, freeCooldowns } from '@/lib/search/free';
import { askInOrder, QuotaError, resetSearchState, type Usage } from '@/lib/search/web';
import type { Backend } from '@/lib/search/types';

const realBrave = braveHttp.get;
const realBing = bingHttp.get;
const usage = (): Usage => ({ tavilyLeft: Infinity, tavily: 0, fallback: 0 });
const rss = (title: string, link: string) => `<rss version="2.0"><channel><item><title>${title}</title><link>${link}</link><description>d</description></item></channel></rss>`;

beforeEach(() => {
  freeCooldowns.reset();
  resetSearchState();
});
afterEach(() => {
  braveHttp.get = realBrave;
  bingHttp.get = realBing;
  freeCooldowns.reset();
  resetSearchState();
});

describe('free backends: cooldowns', () => {
  test('Brave 429 with Retry-After: web and news are left alone at least that long, and the scan is not kept waiting', async () => {
    let calls = 0;
    braveHttp.get = async () => {
      calls++;
      return { status: 429, body: '', retryAfter: '3600' };
    };
    await assert.rejects(brave.search('"x"', null, 10, false));
    assert.equal(calls, 2); // web, then news
    assert.ok(freeCooldowns.waitFor('brave-web') >= 3_500_000);
    assert.ok(freeCooldowns.waitFor('brave-news') >= 3_500_000);
    assert.equal(brave.available!(), false);
    await assert.rejects(brave.search('"y"', null, 10, false));
    assert.equal(calls, 2, 'not asked while cooling down');
  });

  test('Brave refusals in a row double the wait; without Retry-After it starts at the base', async () => {
    braveHttp.get = async () => ({ status: 429, body: '', retryAfter: null });
    await assert.rejects(brave.search('"x"', null, 10, false));
    const first = freeCooldowns.waitFor('brave-web');
    assert.ok(first > 9 * 60_000 && first <= 10 * 60_000, String(first));
    // once the wait is over the next refusal is twice as long
    freeCooldowns.refuse('brave-web');
    assert.ok(freeCooldowns.waitFor('brave-web') > 19 * 60_000);
  });

  test('Bing News: 429 cools it down with its Retry-After; an answer is parsed', async () => {
    bingHttp.get = async () => new Response('', { status: 429, headers: { 'retry-after': '300' } });
    await assert.rejects(bingNews.search('"x"', null, 10, false));
    assert.equal(bingNews.available!(), false);
    assert.ok(freeCooldowns.waitFor('bingnews') >= 299_000);
    freeCooldowns.reset();
    bingHttp.get = async () => new Response(rss('Alex Mercer wins', 'https://news.example.org/a'), { status: 200 });
    const r = await bingNews.search('"x"', null, 10, false);
    assert.deepEqual(r.results.map((x) => x.url), ['https://news.example.org/a']);
  });

  test('Bing News: never more than two requests at a time', async () => {
    let inFlight = 0;
    let most = 0;
    bingHttp.get = async () => {
      most = Math.max(most, ++inFlight);
      await new Promise((r) => setTimeout(r, 20));
      inFlight--;
      return new Response(rss('t', 'https://news.example.org/a'), { status: 200 });
    };
    await Promise.all(Array.from({ length: 6 }, (_, i) => bingNews.search(`"q${i}"`, null, 10, false)));
    assert.equal(most, 2);
  });
});

describe('askInOrder: fallbacks, quota and the cache', () => {
  const fake = (name: string, answer: () => Promise<any>): Backend & { calls: number } => {
    const b = { name, calls: 0, search: async () => (b.calls++, answer()) };
    return b;
  };

  test('Tavily out of quota (432): the next backend answers, and Tavily is not asked again for an hour or more', async () => {
    const tavily = fake('tavily', async () => {
      throw new QuotaError('tavily 432', new Response('', { status: 432 }), true);
    });
    const free = fake('brave', async () => ({ results: [{ url: 'https://a.example.org', title: 'A', snippet: '' }], images: [] }));
    const r = await askInOrder([tavily, free], '"q1"', null, 10, false, usage());
    assert.equal(r.results.length, 1);
    await askInOrder([tavily, free], '"q2"', null, 10, false, usage());
    assert.equal(tavily.calls, 1);
    assert.equal(free.calls, 2);
  });

  test('Tavily 429 with Retry-After: left alone that long, not an hour', async () => {
    const tavily = fake('tavily', async () => {
      throw new QuotaError('tavily 429', new Response('', { status: 429, headers: { 'retry-after': '5' } }), false);
    });
    const free = fake('brave', async () => ({ results: [], images: [] }));
    await askInOrder([tavily, free], '"q"', null, 10, false, usage());
    await askInOrder([tavily, free], '"q-other"', null, 10, false, usage());
    assert.equal(tavily.calls, 1);
  });

  test('an identical query within minutes is answered from memory and costs no credit; a failure is asked again', async () => {
    const tavily = fake('tavily', async () => ({ results: [{ url: 'https://a.example.org', title: 'A', snippet: '' }], images: [] }));
    const u = usage();
    await askInOrder([tavily], '"same"', null, 10, false, u);
    await askInOrder([tavily], '"same"', null, 10, false, u);
    await askInOrder([tavily], '"same"', ['github.com'], 10, false, u); // another question
    assert.equal(tavily.calls, 2);
    assert.equal(u.tavily, 2);

    let fail = true;
    const flaky = fake('brave', async () => {
      if (fail) throw new Error('timeout');
      return { results: [], images: [] };
    });
    await assert.rejects(askInOrder([flaky], '"f"', null, 10, false, usage()));
    fail = false;
    await askInOrder([flaky], '"f"', null, 10, false, usage());
    assert.equal(flaky.calls, 2);
  });

  test('every backend refusing is an error ("couldn\'t look"), never an empty answer', async () => {
    const a = fake('tavily', async () => {
      throw new QuotaError('tavily 432', undefined, true);
    });
    const b = fake('brave', async () => {
      throw new Error('brave-web refused (429)');
    });
    await assert.rejects(askInOrder([a, b], '"z"', null, 10, false, usage()));
  });
});
