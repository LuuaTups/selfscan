// Full free scan through the web provider with NO Tavily key: proves the fallback path. Never calls Tavily.
import { registerHooks } from 'node:module';
registerHooks({ resolve: (s, c, next) => next(/^\.\.?\//.test(s) && !/\.m?[jt]s$/.test(s) ? s + '.ts' : s, c) });
for (const k of ['TAVILY_API_KEY', 'EXA_API_KEY', 'SEARXNG_URL']) delete process.env[k];
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (new URL(url).hostname.endsWith('tavily.com')) throw new Error('must not call Tavily');
  return realFetch(input, init);
};
const { webProvider } = await import('../lib/search/web.ts');
const target = process.argv[2] ?? 'robin.rattasep@example.com';
const t0 = Date.now();
let findings = 0, images: string[] = [];
const cats: Record<string, number> = {};
try {
  for await (const ev of webProvider.searchPerson({ name: target } as any)) {
    if (ev.type === 'finding') { findings++; cats[ev.finding.category] = (cats[ev.finding.category] ?? 0) + 1; if (ev.finding.signal !== 'coverage') console.log('-', ev.finding.confidence, '|', ev.finding.sourceDomain, '|', ev.finding.title.slice(0, 80)); }
    if (ev.type === 'images') images = ev.urls;
  }
  console.log('DONE findings=', findings, 'cats=', JSON.stringify(cats), 'images=', images.length, images.slice(0, 6), 'ms=', Date.now() - t0);
} catch (e) { console.log('SCAN ERROR', String(e), 'findings=', findings); }
