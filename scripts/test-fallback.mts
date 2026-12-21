// Tries the search that needs no key: Brave, Bing News and the direct lookups. Never calls Tavily (its host is refused below).
//   node --experimental-strip-types scripts/test-fallback.mts ["query"] [email]   real requests, a handful
//   node --experimental-strip-types scripts/test-fallback.mts --offline           no requests: checks the Tavily budget and the fallbacks
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { registerHooks } from 'node:module';
import type { AddressInfo } from 'node:net';

// The app's imports have no file ending, which Node doesn't resolve by itself. None of the files used here is server-only.
registerHooks({
  resolve: (specifier, context, next) => next(/^\.\.?\//.test(specifier) && !/\.m?[jt]s$/.test(specifier) ? `${specifier}.ts` : specifier, context),
});
for (const k of ['TAVILY_API_KEY', 'EXA_API_KEY', 'SEARXNG_URL', 'TAVILY_FREE_BUDGET']) delete process.env[k];
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (new URL(url).hostname.endsWith('tavily.com')) throw new Error('this test must not call Tavily');
  return realFetch(input, init);
};

const { braveHttp, curlPage, freeBackends, parseBrave, parseBingNews, urlFromBreadcrumb } = await import('../lib/search/free.ts');
const { directLookups } = await import('../lib/search/direct.ts');
const { SearchUnavailable, webProvider } = await import('../lib/search/web.ts');
const { parseEmail } = await import('../lib/target.ts');
const { handleVariants } = await import('../lib/handles.ts');

const args = process.argv.slice(2);
if (args[0] === '--offline') await offline();
else await live(args[0] ?? '"Linus Torvalds"', args[1] ?? 'torvalds@linux-foundation.org');

async function live(query: string, email: string) {
  for (const b of freeBackends) {
    for (const domains of [null, ['github.com', 'theregister.com']]) {
      const at = Date.now();
      try {
        const { results } = await b.search(query, domains, 5, false);
        console.log(`\n== ${b.name}${domains ? ` on ${domains.join(', ')}` : ''}: ${results.length} results, ${Date.now() - at} ms`);
        for (const r of results) console.log(`- ${r.title}\n  ${r.url}\n  ${r.snippet.slice(0, 120)}\n  images: ${r.images?.join(' ') || '-'}`);
      } catch (e) {
        console.log(`\n== ${b.name}: ${e}`);
      }
    }
  }
  const t = parseEmail(email);
  const { hits, lookups } = await directLookups(t, handleVariants(t), email);
  console.log(`\n== direct: ${lookups} lookups, ${hits.length} hits`);
  for (const { finding: f, image } of hits) console.log(`- [${f.confidence}] ${f.title}\n  ${f.url}\n  ${f.snippet}\n  image: ${image ?? '-'}`);
}

async function offline() {
  type Mode = { tavily: number | 'empty' | 'invalid' | 'down'; brave: number | 'captcha' | 'empty' | 'down' | 'results'; bing: number };
  let mode: Mode;
  let tavily: string[] = [], brave: string[] = [], bing: string[] = [];
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname === 'api.tavily.com') {
      const body = JSON.parse(String(init?.body));
      tavily.push(`${body.query}${body.include_domains ? ` @${body.include_domains[0]}` : ''}`);
      if (mode.tavily === 'down') throw new TypeError('fetch failed');
      if (mode.tavily === 'invalid') return new Response('<html>');
      return mode.tavily === 'empty' ? json({ results: [] }) : json({ results: [{ url: 'https://example.com/a', title: 'alex.mercer94', content: 'x' }] }, mode.tavily);
    }
    assert.notEqual(url.hostname, 'search.brave.com', 'Brave is not asked through fetch');
    if (url.hostname === 'www.bing.com') {
      bing.push(url.search);
      return new Response('<rss></rss>', { status: mode.bing });
    }
    return new Response('{}', { status: 404 });
  };
  braveHttp.get = async (address) => {
    const url = new URL(address);
    assert.equal(url.hostname, 'search.brave.com');
    brave.push(url.pathname);
    if (mode.brave === 'down') throw new Error('curl failed (28)');
    if (mode.brave === 'captcha') return { status: 200, body: '<title>Brave Search</title> flagged as being suspicious' };
    if (mode.brave === 'results') return { status: 200, body: '<title>q - Brave Search</title><div class="snippet x" data-type="web"><a href="https://example.com/b">s</a><div class="title t" title="alex.mercer94">A</div></div>' };
    return { status: mode.brave === 'empty' ? 200 : mode.brave, body: '<title>q - Brave Search</title> captcha' };
  };
  const g = globalThis as any;
  await curlChecks();

  // Two Brave requests at once: one after the other, with the pause between them.
  mode = { tavily: 200, brave: 'empty', bing: 200 };
  const started = Date.now();
  await Promise.all([freeBackends[0].search('a', null, 5, false), freeBackends[0].search('b', null, 5, false)]); // web and news each
  assert.ok(brave.length === 4 && Date.now() - started >= 3 * 1190, 'Brave is asked politely');
  // From here on without the pause.
  const realTimeout = globalThis.setTimeout;
  globalThis.setTimeout = ((f: () => void, ms?: number) => realTimeout(f, ms && ms <= 1200 ? 0 : ms)) as typeof setTimeout;

  const log = console.log;
  console.warn = () => {};
  const scan = async (m: Mode, name: string, deep = false, budget?: string) => {
    mode = m;
    tavily = []; brave = []; bing = [];
    g.__exhausted.clear(); g.__freeBlocked.clear();
    process.env.TAVILY_API_KEY = 'fake';
    if (budget) process.env.TAVILY_FREE_BUDGET = budget;
    else delete process.env.TAVILY_FREE_BUDGET;
    const lines: string[] = [];
    console.log = (s: string) => void lines.push(s);
    let failed = false;
    try {
      for await (const _ of webProvider.searchPerson({ name, deep }));
    } catch (e) {
      if (!(e instanceof SearchUnavailable)) throw e;
      failed = true;
    } finally {
      console.log = log;
    }
    assert.equal(lines.length, 1);
    assert.ok(!lines[0].includes(name), 'the log line must not name anyone');
    return { failed, line: lines[0] };
  };

  const email = 'alex.mercer94@gmail.com';
  const ok: Mode = { tavily: 200, brave: 429, bing: 200 };

  let r = await scan(ok, email);
  log(r.line, tavily);
  assert.deepEqual(tavily, [`"${email}"`, '"alex.mercer94"', '"alex.mercer94" @linkedin.com', '"alex mercer" @linkedin.com'].sort((a, b) => tavily.indexOf(a) - tavily.indexOf(b)));
  assert.ok(!r.failed && bing.length > 0);
  assert.deepEqual(brave, ['/search', '/news'], 'a refusal is not followed by more requests');

  await scan(ok, email, false, '2');
  assert.deepEqual([...tavily].sort(), [`"${email}"`, '"alex.mercer94" @linkedin.com'].sort());
  await scan(ok, email, false, '0');
  assert.equal(tavily.length, 0);
  await scan(ok, 'Alex Mercer');
  assert.ok(tavily.length === 4 && !tavily.some((x) => x.endsWith(' news')));
  r = await scan(ok, email, true);
  log(r.line);
  assert.ok(tavily.length > 15 && bing.length === 0, 'the paid scan is not rationed');

  for (const bad of [429, 432, 433, 402, 403, 500, 'invalid', 'down', 'empty'] as const) {
    r = await scan({ ...ok, tavily: bad }, email);
    assert.ok(!r.failed && tavily.length <= 4 && bing.length >= 8, `tavily ${bad} is answered by the free chain`);
  }
  r = await scan({ tavily: 429, brave: 'results', bing: 500 }, email);
  assert.ok(!r.failed && brave.includes('/search'), 'Brave alone can answer');
  brave = [];
  const web = await freeBackends[0].search('a', null, 5, false);
  assert.deepEqual([web.results.map((x) => x.url), brave], [['https://example.com/b'], ['/search']], 'news is not asked when web answered');
  g.__freeBlocked.clear();
  mode = { tavily: 429, brave: 'down', bing: 200 };
  await assert.rejects(freeBackends[0].search('a', null, 5, false), /curl failed/);
  assert.equal(g.__freeBlocked.size, 0, 'a timeout is not a refusal');
  for (const refusal of [429, 403, 'captcha'] as const) {
    g.__freeBlocked.clear();
    mode = { tavily: 429, brave: refusal, bing: 200 };
    await assert.rejects(freeBackends[0].search('a', null, 5, false), /blocked/);
    assert.ok(!freeBackends[0].available(), `${refusal} starts the cooldown`);
  }
  r = await scan({ tavily: 429, brave: 'captcha', bing: 500 }, email);
  assert.ok(r.failed, 'nobody could answer: the scan fails');
  r = await scan({ tavily: 'empty', brave: 'captcha', bing: 500 }, 'Alex Mercer', true);
  assert.ok(!r.failed, "Tavily's empty answer stands when the free chain fails");

  assert.equal(urlFromBreadcrumb('https://example.com › people › alex'), 'https://example.com/people/alex');
  for (const doubtful of ['https://a.com › some page', 'https://a.com › abc...', 'https://a.com › a…', 'https://youtube.com › watch']) assert.equal(urlFromBreadcrumb(doubtful), null);
  const b64 = Buffer.from('http://cdn.example.com/people/alex-photo.jpg').toString('base64url').replace(/(.{16})/g, '$1/');
  const [hit] = parseBrave(`<div class="snippet x" data-type="news"><a href="https://e.com/a?b=1&amp;c=2">s</a><div class="title t" title="A &amp; B">A</div><div class="description d"><!---->Text &#39;q&#39;<!----></div><img src="https://imgs.search.brave.com/sig/rs:fit:200:200:1:0/g:ce/${b64}"></div>`);
  assert.deepEqual(hit, { url: 'https://e.com/a?b=1&c=2', title: 'A & B', snippet: "Text 'q'", images: ['https://cdn.example.com/people/alex-photo.jpg'] });
  const [item] = parseBingNews('<item><title>T</title><link>http://www.bing.com/news/apiclick.aspx?a=1&amp;url=https%3a%2f%2fe.com%2fa%3fb%3d1&amp;c=2</link><description>D</description><News:Image>http://www.bing.com/th?id=X.1&amp;pid=News</News:Image></item>');
  assert.deepEqual(item, { url: 'https://e.com/a?b=1', title: 'T', snippet: 'D', images: ['https://www.bing.com/th?id=X.1&pid=News'] });
  log('offline checks passed');
}

/** The real curl against a server on this machine. */
async function curlChecks() {
  const server = createServer((req, res) => {
    if (req.url === '/moved') return void res.writeHead(302, { location: '/page?q=%22a%20b%22' }).end();
    if (req.url === '/refused') return void res.writeHead(429).end('no');
    if (req.url === '/huge') return void res.end('x'.repeat(9 * 1024 * 1024));
    if (req.url === '/slow') return;
    res.end(`${req.url}\n${req.headers['user-agent']}\n${req.headers['accept-language']}\nõ\n`);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const mocked = globalThis.fetch;
  let fetched = 0;
  globalThis.fetch = (input, init) => (fetched++, realFetch(input, init));
  try {
    const page = await curlPage(`${base}/moved`, 5000);
    assert.equal(page.status, 200);
    assert.match(page.body, /^\/page\?q=%22a%20b%22\nMozilla\/5\.0 .*\nen-US,en;q=0\.9\nõ\n$/);
    assert.deepEqual(await curlPage(`${base}/refused`, 5000), { status: 429, body: 'no' });
    const quiet = (e: Error) => /^curl failed/.test(e.message) && !e.message.includes(base);
    await assert.rejects(curlPage(`${base}/slow`, 1000), quiet, 'gives up in time, without naming the address');
    await assert.rejects(curlPage(`${base}/huge`, 5000), quiet, 'the size is limited');
    assert.equal((await curlPage(`${base}/refused`, 5000, ['/nonexistent/curl', 'curl'])).status, 429);
    assert.equal(fetched, 0);
    assert.deepEqual(await curlPage(`${base}/refused`, 5000, ['/nonexistent/curl', 'no-such-curl']), { status: 429, body: 'no' });
    assert.equal(fetched, 1, 'without curl it is fetch');
  } finally {
    globalThis.fetch = mocked;
    server.closeAllConnections();
    server.close();
  }
}
