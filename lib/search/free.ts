import { execFile } from 'node:child_process';
import { photoUrl } from '../photos';
import { Cooldowns, retryAfterMs, type CooldownRule } from './limits';
import type { Backend, WebResponse, WebResult } from './types';

// Search without an API key: the last links of the chain in ./web.ts.
//   brave    — Brave's web results while it lets us, otherwise its news results
//   bingnews — Bing News as RSS: news articles only
// Both read public pages that were not made for this, so they are asked politely: Brave gets one request at a time with a pause
// between them, Bing two at a time, and once either says no it is left alone for its cooldown (longer with every refusal in a
// row, and never shorter than its Retry-After) instead of being asked again. Identical queries are answered from ./web.ts's cache.
// Checked and left out (24.12.2026): Google News RSS (its feed is licensed for personal, non-commercial feed readers only),
// DuckDuckGo's HTML page (answers servers with a 202 challenge), Yahoo (500), Mojeek (no answer from here).

const TIMEOUT = 8000;
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
};

// ---- Cooldowns ------------------------------------------------------------------------------

type Service = 'brave-web' | 'brave-news' | 'bingnews';
/**
 * How long a service that said no (429, 403, a captcha) is left alone: the base wait, doubled with every refusal in a row up to
 * the max, or longer when its Retry-After says so. Then one probe at a time sees whether it is back (./limits.ts).
 */
const COOLDOWN: Record<Service, CooldownRule> = {
  'brave-web': { base: 10 * 60_000, max: 3 * 60 * 60_000 },
  'brave-news': { base: 5 * 60_000, max: 2 * 60 * 60_000 },
  bingnews: { base: 2 * 60_000, max: 60 * 60_000 },
};

const g = globalThis as unknown as { __freeCooldowns?: Cooldowns<Service>; __braveQueue?: { tail: Promise<unknown>; last: number } };
export const freeCooldowns = (g.__freeCooldowns ??= new Cooldowns<Service>(COOLDOWN));
const open = (s: Service) => freeCooldowns.open(s);

/** A refusal: the service is left alone for its cooldown. Not worth a warning each time it is skipped meanwhile. */
export class Refused extends Error {}
function refuse(s: Service, why: string, retryAfter: number | null = null): never {
  const wait = freeCooldowns.refuse(s, retryAfter);
  throw new Refused(`${s} refused (${why}), left alone for ${Math.round(wait / 60_000)} min`);
}

/** One request to a service, as its probe when it had refused before: an answer opens it again, a refusal backs off further. */
async function guarded<T>(s: Service, run: () => Promise<T>): Promise<T> {
  freeCooldowns.begin(s);
  try {
    const v = await run();
    freeCooldowns.ok(s);
    return v;
  } catch (e) {
    if (!(e instanceof Refused)) freeCooldowns.done(s);
    throw e;
  }
}

// ---- Reading HTML and RSS -------------------------------------------------------------------

const ENTITIES: Record<string, string> = { quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', amp: '&' };
/** One pass, so "&amp;lt;" becomes "&lt;" and not "<". */
export const decodeEntities = (s: string) =>
  s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi, (all, dec, hex, name) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? all;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
const plain = (html: string) => decodeEntities(html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
};

/** `site:` filters for the query. The longest lists are cut: a query of twenty sites gets refused or ignored. */
const MAX_SITES = 10;
function withSites(q: string, domains: string[] | null) {
  if (!domains?.length) return q;
  return `${/ OR /.test(q) ? `(${q})` : q} (${domains.slice(0, MAX_SITES).map((d) => `site:${d}`).join(' OR ')})`;
}

/** The filter is sometimes ignored, and a page from elsewhere would be counted under a site it isn't on. */
const onSites = (results: WebResult[], domains: string[] | null) =>
  domains?.length ? results.filter((r) => domains.some((d) => hostOf(r.url) === d || hostOf(r.url).endsWith(`.${d}`))) : results;

// ---- Brave ----------------------------------------------------------------------------------

const GAP_MS = 1200;
/** Waiting for a turn, web and news together. When it is busy the next backend gets the query instead. */
const BRAVE_LIMIT_MS = 14_000;

/**
 * Runs one request at a time over the whole server. Rejects when the turn hasn't come before the deadline, and without waiting
 * out the pause when the service refused somebody else in the meantime.
 */
function inTurn<T>(service: Service, deadline: number, run: () => Promise<T>): Promise<T> {
  const queue = (g.__braveQueue ??= { tail: Promise.resolve(), last: 0 });
  return new Promise<T>((resolve, reject) => {
    let expired = false;
    const latest = deadline - 2000; // starting later than this leaves no time for an answer
    const timer = setTimeout(() => {
      expired = true;
      reject(new Error('brave is busy'));
    }, Math.max(0, latest - Date.now()));
    queue.tail = queue.tail.then(async () => {
      if (expired) return;
      if (!open(service)) {
        clearTimeout(timer);
        return reject(new Error(`${service} is cooling down`));
      }
      const pause = queue.last + GAP_MS - Date.now();
      if (pause > 0) await new Promise((r) => setTimeout(r, pause));
      if (expired) return;
      clearTimeout(timer);
      try {
        resolve(await run());
      } catch (e) {
        reject(e);
      }
      queue.last = Date.now();
    });
  });
}

/** `retryAfter`: the service's Retry-After header, as it stands. */
type Page = { status: number; body: string; retryAfter?: string | null };
const MAX_PAGE = 8 * 1024 * 1024;

/** One GET through curl. Null when this curl could not be started. Errors never carry the command: the address names who is searched for. */
function curlGet(bin: string, url: string, ms: number): Promise<Page | null> {
  const args = ['-q', '-s', '-L', '--max-redirs', '5', '--compressed', '--max-time', (ms / 1000).toFixed(1), '-A', HEADERS['User-Agent'], '-H', `Accept-Language: ${HEADERS['Accept-Language']}`, '-w', '\n%{http_code} %header{retry-after}', url];
  return new Promise<Page | null>((resolve, reject) => {
    // The timeout here is for a curl that hangs despite its own.
    execFile(bin, args, { encoding: 'utf8', maxBuffer: MAX_PAGE, timeout: ms + 1000, killSignal: 'SIGKILL', windowsHide: true }, (e, out) => {
      if (e) {
        if (String((e as NodeJS.ErrnoException).syscall).startsWith('spawn')) return resolve(null);
        return reject(new Error(`curl failed (${e.code ?? e.signal})`)); // 28 is its timeout
      }
      const cut = out.lastIndexOf('\n');
      const [code, ...after] = out.slice(cut + 1).trim().split(' ');
      const status = Number(code);
      if (cut < 0 || !(status >= 100)) return reject(new Error('curl: no status'));
      resolve({ status, body: out.slice(0, cut), retryAfter: after.join(' ') || null });
    });
  });
}

/** Brave answers Node's own fetch with 429 every time. Through curl news works; web results still get a 429 at times. Fetch is only for machines without curl. */
export async function curlPage(url: string, ms: number, bins = ['/usr/bin/curl', 'curl']): Promise<Page> {
  const end = Date.now() + ms;
  for (const bin of bins) {
    const page = await curlGet(bin, url, ms).catch((e) => {
      if (String(e?.syscall).startsWith('spawn')) return null; // some failures to start are thrown, not reported
      throw e;
    });
    if (page) return page;
  }
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(Math.max(1, end - Date.now())) });
  return { status: res.status, body: await res.text(), retryAfter: res.headers.get('retry-after') };
}

/** How Brave's pages are fetched. An object so that the offline test can put its own function here. */
export const braveHttp = { get: (url: string, ms: number): Promise<Page> => curlPage(url, ms) };

/** Brave serves pictures through its own proxy: the original address is the base64url at the end, cut into pieces by slashes. */
export function braveImages(html: string): string[] {
  const out = new Set<string>();
  for (const [, width, encoded] of html.matchAll(/https:\/\/imgs\.search\.brave\.com\/[^/"\s]+\/rs:[a-z-]+:(\d+):[^/"\s]*\/g:[a-z]+\/([\w/=-]+)/g)) {
    if (Number(width) < 100) continue; // favicons
    const original = decodeEntities(Buffer.from(encoded.replace(/[/=]/g, ''), 'base64url').toString('utf8')); // some are taken from HTML as they stood
    if (!/^https?:\/\//i.test(original) || hostOf(original).endsWith('search.brave.com')) continue;
    const photo = photoUrl(original.replace(/^http:/i, 'https:'));
    if (photo) out.add(photo);
  }
  return [...out].slice(0, 3);
}

/**
 * Web results hide their link and only show it as "https://host › part › part". That is the address as long as nothing was
 * shortened, prettified or left out (a "?v=…"), so anything doubtful returns null: a wrong link is worse than one result fewer.
 */
export function urlFromBreadcrumb(cite: string): string | null {
  const [origin, ...path] = cite.split('›').map((s) => s.trim());
  if (!/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(origin)) return null;
  if (path.some((s) => !/^[\w.~%@+,:-]+$/.test(s) || /\.{2,}/.test(s))) return null;
  if (/^(watch|search|item|results|viewtopic|showthread|p)$|\.(php|aspx?|cgi|jsp)$/i.test(path[path.length - 1] ?? '')) return null; // these need the part after "?"
  const url = `https://${[origin.replace(/^https?:\/\//i, ''), ...path].join('/')}`;
  return URL.canParse(url) ? url : null;
}

export function parseBrave(html: string): WebResult[] {
  const starts = [...html.matchAll(/<div\b[^>]*\bclass="snippet[ "][^>]*>/g)];
  return starts.flatMap((m, i): WebResult[] => {
    const type = /\bdata-type="(\w+)"/.exec(m[0])?.[1];
    if (type !== 'news' && type !== 'web') return []; // "Find elsewhere", videos, ads
    const body = html.slice(m.index, starts[i + 1]?.index ?? m.index + 20_000);
    const href = decodeEntities(/<a\b[^>]*\bhref="([^"]+)"/.exec(body)?.[1] ?? '');
    const direct = /^https?:\/\//i.test(href) && !hostOf(href).endsWith('search.brave.com') ? href : null;
    const cite = /<cite\b[^>]*\bclass="[^"]*snippet-url[^"]*"[^>]*>([\s\S]*?)<\/cite>/.exec(body)?.[1];
    const url = direct ?? (cite ? urlFromBreadcrumb(plain(cite)) : null);
    const heading = /<div\b[^>]*\bclass="(?:[^"]* )?title[ "][^>]*>([\s\S]*?)<\/div>/.exec(body);
    const title = plain(/\btitle="([^"]*)"/.exec(heading?.[0].split('>')[0] ?? '')?.[1] || heading?.[1] || '');
    if (!url || !title) return [];
    const text = /<div\b[^>]*\bclass="(?:[^"]* )?description[ "][^>]*>([\s\S]*?)<\/div>/.exec(body) ?? /<div\b[^>]*\bclass="(?:[^"]* )?content[ "][^>]*>([\s\S]*?)<\/div>/.exec(body);
    return [{ url, title, snippet: plain(text?.[1] ?? '').slice(0, 400), images: braveImages(body) }];
  });
}

async function bravePage(kind: 'web' | 'news', query: string, deadline: number): Promise<WebResult[]> {
  const service: Service = `brave-${kind}`;
  return inTurn(service, deadline, () => guarded(service, async () => {
    const url = `https://search.brave.com/${kind === 'web' ? 'search' : 'news'}?q=${encodeURIComponent(query)}`;
    const { status, body: html, retryAfter } = await braveHttp.get(url, Math.max(1000, Math.min(TIMEOUT, deadline - Date.now())));
    if (status === 429 || status === 403) refuse(service, String(status), retryAfterMs(retryAfter));
    if (status < 200 || status > 299) throw new Error(`${service} ${status}`);
    const results = parseBrave(html);
    // Every page of theirs mentions a captcha somewhere in its scripts; only the challenge says this, or has no query in its title.
    if (!results.length && (/flagged as being suspicious|schedule a captcha/i.test(html) || !/<title>[^<]+ - Brave Search<\/title>/i.test(html))) refuse(service, 'captcha');
    // Results we can't read are a changed page, not an empty answer. (Web results may all have doubtful links.)
    if (!results.length && kind === 'news' && /data-type="news"/.test(html)) throw new Error('brave-news: unreadable results');
    return results;
  }));
}

export const brave: Backend = {
  name: 'brave',
  available: () => open('brave-web') || open('brave-news'),
  async search(q, domains, n): Promise<WebResponse> {
    const query = withSites(q, domains);
    const deadline = Date.now() + BRAVE_LIMIT_MS;
    let answered = false;
    let error: unknown = new Error('brave is cooling down');
    for (const kind of ['web', 'news'] as const) {
      if (!open(`brave-${kind}`)) continue;
      try {
        const results = onSites(await bravePage(kind, query, deadline), domains);
        if (results.length) return { results: results.slice(0, n), images: [] };
        answered = true;
      } catch (e) {
        error = e;
        if (!/cooling down/.test(String(e))) console.warn('[search]', String(e));
      }
    }
    if (!answered) throw error;
    return { results: [], images: [] };
  },
};

// ---- Bing News ------------------------------------------------------------------------------

export function parseBingNews(xml: string): WebResult[] {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].flatMap(([, item]): WebResult[] => {
    const field = (tag: string) => {
      const raw = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(item)?.[1] ?? '';
      const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(raw);
      return cdata ? cdata[1] : decodeEntities(raw);
    };
    const link = field('link').trim();
    let url = link;
    try {
      url = new URL(link).searchParams.get('url') || link; // apiclick.aspx?…&url=<the article>
    } catch {}
    const title = plain(field('title'));
    if (!/^https?:\/\//i.test(url) || !title) return [];
    const image = photoUrl(field('News:Image').trim().replace(/^http:/i, 'https:'));
    return [{ url, title, snippet: plain(field('description')).slice(0, 400), images: image ? [image] : [] }];
  });
}

/** At most this many feed requests at a time over the whole server: a scan whose Brave is cooling down sends it all its queries. */
const BING_PARALLEL = 2;
const bingSlots = { busy: 0, waiting: [] as (() => void)[] };
async function bingTurn<T>(run: () => Promise<T>): Promise<T> {
  if (bingSlots.busy >= BING_PARALLEL) await new Promise<void>((r) => bingSlots.waiting.push(r));
  bingSlots.busy++;
  try {
    return await run();
  } finally {
    bingSlots.busy--;
    bingSlots.waiting.shift()?.();
  }
}

/** How Bing's feed is fetched; the offline tests put their own function here. */
export const bingHttp = { get: (url: string): Promise<Response> => fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT) }) };

export const bingNews: Backend = {
  name: 'bingnews',
  available: () => open('bingnews'),
  async search(q, domains, n): Promise<WebResponse> {
    return guarded('bingnews', async () => {
      const res = await bingTurn(() => bingHttp.get(`https://www.bing.com/news/search?q=${encodeURIComponent(withSites(q, domains))}&format=rss`));
      if (res.status === 429 || res.status === 403) refuse('bingnews', String(res.status), retryAfterMs(res.headers.get('retry-after')));
      if (!res.ok) throw new Error(`bingnews ${res.status}`);
      const xml = await res.text();
      if (!/<rss\b/.test(xml)) throw new Error('bingnews: not a feed');
      return { results: onSites(parseBingNews(xml), domains).slice(0, n), images: [] };
    });
  },
};

/** In the order they are asked. */
export const freeBackends: Backend[] = [brave, bingNews];
