import { handleVariants, type HandleVariants } from '../handles';
import { photoUrl } from '../photos';
import { isEmail, parseEmail, personName, type EmailTarget } from '../target';
import { directJobs, type DirectHit } from './direct';
import { freeBackends, Refused } from './free';
import { Cooldowns, retryAfterMs, TtlCache, type CooldownRule } from './limits';
import { commonNameHandle, nameSideBySide, sensitivePage, spelledName } from './namesakes';
export { commonNameHandle } from './namesakes';
import { BREACH_SOURCE, breachFindings, directoryCoverage, gravatarFinding } from './signals';
import type { Backend, Candidate, Category, Confidence, Finding, SearchProvider, SearchQuery, SourceEvent, SourceInfo, WebResponse, WebResult } from './types';

// Real search. Backends are tried in order; when one runs out of quota or errors, the next takes over (and the exhausted one is
// skipped for an hour):
//   TAVILY_API_KEY  — 1,000 searches/month free, no card      (https://tavily.com)
//   EXA_API_KEY     — $10 credit/month free, no card          (https://exa.ai)
//   SEARXNG_URL     — your own SearXNG instance (free, self-hosted metasearch), JSON format enabled
//   Brave, Bing News — always there, without a key (./free.ts). Mostly news, so they widen a search but don't replace the ones above.
// A free scan spends at most TAVILY_FREE_BUDGET (default 4) Tavily searches, on its best queries (see tavilyPicks). Its other
// queries, 8 to 10 in total for an email address and 5 for a name, go straight to Brave and Bing News.
// Breach records, Gravatar, the people-search directories (./signals.ts) and accounts on GitHub, WordPress.com and Stack Overflow
// (./direct.ts) are checked next to it without using a search.
// The paid deep scan (q.deep) runs up to ~30 queries at Tavily's "advanced" depth (2 credits each), once per purchase.

/** The backend refused: out of quota (Tavily 432/433, Exa 402) or too many requests (429). `retryAfter` in ms, when it said. */
export class QuotaError extends Error {
  retryAfter: number | null;
  monthly: boolean;
  constructor(msg: string, res?: Response, monthly = false) {
    super(msg);
    this.retryAfter = retryAfterMs(res?.headers.get('retry-after'));
    this.monthly = monthly;
  }
}
/** Every search backend failed (out of credits / down): the scan is retried later instead of showing "nothing found". */
export class SearchUnavailable extends Error {
  constructor() {
    super('SEARCH_UNAVAILABLE');
  }
}

const TIMEOUT = 10_000;
const MAX_IMAGES = 12;

/** Matches on a mere variant of the username or name, per scan: enough to choose from, never so many that they drown the sure ones. */
const MAX_POSSIBLE = 15;

/** The images a backend attaches to one result, whichever field it uses for them. */
function resultImages(r: any): string[] {
  const all = [...(Array.isArray(r.images) ? r.images : []), r.image, r.thumbnail, r.thumbnail_src, r.img_src];
  return [...new Set(all.map(photoUrl).filter((u): u is string => !!u))].slice(0, 3);
}

function tavily(key: string): Backend {
  return {
    name: 'tavily',
    async search(q, domains, n, deep) {
      const res = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, max_results: Math.min(20, n), search_depth: deep ? 'advanced' : 'basic', include_images: true, ...(domains ? { include_domains: domains } : {}) }),
        signal: AbortSignal.timeout(TIMEOUT),
      });
      if ([429, 432, 433].includes(res.status)) throw new QuotaError(`tavily ${res.status}`, res, res.status !== 429);
      if (!res.ok) throw new Error(`tavily ${res.status}`);
      const j = await res.json();
      if (!Array.isArray(j?.results)) throw new Error('tavily: invalid answer');
      const images = (Array.isArray(j.images) ? j.images : []).map(photoUrl).filter((u: string | null): u is string => !!u);
      return { results: j.results.map((r: any) => ({ url: r.url, title: r.title ?? '', snippet: String(r.content ?? '').slice(0, 400), score: Number(r.score) || 0, images: resultImages(r) })), images };
    },
  };
}

function exa(key: string): Backend {
  return {
    name: 'exa',
    async search(q, domains, n) {
      const res = await fetch('https://api.exa.ai/search', {
        method: 'POST',
        headers: { 'x-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          numResults: Math.min(25, n),
          type: 'auto',
          ...(domains ? { includeDomains: domains } : {}),
          contents: { text: { maxCharacters: 400 } },
        }),
        signal: AbortSignal.timeout(TIMEOUT),
      });
      if ([402, 429].includes(res.status)) throw new QuotaError(`exa ${res.status}`, res, res.status === 402);
      if (!res.ok) throw new Error(`exa ${res.status}`);
      const j = await res.json();
      return { results: (j.results ?? []).map((r: any) => ({ url: r.url, title: r.title ?? '', snippet: String(r.text ?? (r.highlights ?? []).join(' ')).slice(0, 400), score: Number(r.score) || 0, images: resultImages(r) })), images: [] };
    },
  };
}

function searxng(base: string): Backend {
  return {
    name: 'searxng',
    async search(q, domains, n) {
      const query = domains ? `${q} (${domains.map((d) => `site:${d}`).join(' OR ')})` : q;
      const res = await fetch(`${base.replace(/\/$/, '')}/search?q=${encodeURIComponent(query)}&format=json`, { signal: AbortSignal.timeout(TIMEOUT) });
      if (res.status === 429) throw new QuotaError('searxng 429', res);
      if (!res.ok) throw new Error(`searxng ${res.status}`);
      const j = await res.json();
      return { results: (j.results ?? []).slice(0, n).map((r: any) => ({ url: r.url, title: r.title ?? '', snippet: String(r.content ?? '').slice(0, 400), images: resultImages(r) })), images: [] };
    },
  };
}

/**
 * Keyed backends that said no. Too many requests (429): a minute, doubling with each refusal in a row, or its Retry-After. Out
 * of quota for the month (Tavily 432/433, Exa 402): an hour, doubling up to half a day, so a used-up plan is not asked by
 * every scan. Each is let through again one probe at a time (./limits.ts).
 */
type Keyed = 'tavily' | 'exa' | 'searxng';
const RATE: CooldownRule = { base: 60_000, max: 30 * 60_000 };
const QUOTA: CooldownRule = { base: 60 * 60_000, max: 12 * 60 * 60_000 };
const g = globalThis as unknown as { __keyedRate?: Cooldowns<Keyed>; __keyedQuota?: Cooldowns<Keyed>; __searchCache?: TtlCache<WebResponse> };
const rateLimited = (g.__keyedRate ??= new Cooldowns<Keyed>({ tavily: RATE, exa: RATE, searxng: RATE }));
const outOfQuota = (g.__keyedQuota ??= new Cooldowns<Keyed>({ tavily: QUOTA, exa: QUOTA, searxng: QUOTA }));
const keyed = (name: string): name is Keyed => name === 'tavily' || name === 'exa' || name === 'searxng';
const keyedOpen = (name: string) => !keyed(name) || (rateLimited.open(name) && outOfQuota.open(name));

/**
 * The answers to identical queries, for a few minutes: the same address scanned twice, a deep scan right after the free one, a
 * name searched by two visitors. A found page is kept ten minutes, an empty answer three. Failures are never kept.
 */
const answers = (g.__searchCache ??= new TtlCache<WebResponse>(400));
const FOUND_TTL = 10 * 60_000;
const EMPTY_TTL = 3 * 60_000;

/** For the tests: every backend open again, nothing remembered. */
export function resetSearchState() {
  rateLimited.reset();
  outOfQuota.reset();
  answers.clear();
}

/** Never empty: the free ones need no key. */
export function configuredBackends(): Backend[] {
  const list: Backend[] = [];
  if (process.env.TAVILY_API_KEY) list.push(tavily(process.env.TAVILY_API_KEY));
  if (process.env.EXA_API_KEY) list.push(exa(process.env.EXA_API_KEY));
  if (process.env.SEARXNG_URL) list.push(searxng(process.env.SEARXNG_URL));
  return [...list, ...freeBackends];
}

/** What one scan used. `tavilyLeft` is shared by all its queries. */
export type Usage = { tavilyLeft: number; tavily: number; fallback: number };

/** Tavily searches in one free scan. 0 keeps free scans off Tavily altogether. */
function freeBudget() {
  const n = Number(process.env.TAVILY_FREE_BUDGET?.trim() || NaN);
  return Number.isInteger(n) && n >= 0 ? n : 4;
}

/**
 * The first backend that answers, or the answer to the same query a few minutes ago (which costs no credit). Throws when none
 * could: "nothing found" is an answer, "couldn't look" is not.
 */
export async function askInOrder(backends: Backend[], q: string, domains: string[] | null, n: number, deep: boolean, usage: Usage): Promise<WebResponse> {
  const key = JSON.stringify([q, domains, n, deep]);
  return answers.once(key, (r) => (r.results.length ? FOUND_TTL : EMPTY_TTL), () => askChain(backends, q, domains, n, deep, usage));
}

async function askChain(backends: Backend[], q: string, domains: string[] | null, n: number, deep: boolean, usage: Usage): Promise<WebResponse> {
  let lastErr: unknown = null;
  let counted = false;
  for (const b of backends) {
    if (!keyedOpen(b.name) || b.available?.() === false) continue;
    if (b.name === 'tavily') {
      if (usage.tavilyLeft <= 0) continue;
      usage.tavilyLeft--;
      usage.tavily++;
    } else if (!counted) {
      counted = true;
      usage.fallback++;
    }
    const probing = keyed(b.name) && (rateLimited.begin(b.name) || outOfQuota.begin(b.name));
    try {
      const found = await b.search(q, domains, n, deep);
      if (keyed(b.name)) rateLimited.ok(b.name), outOfQuota.ok(b.name);
      if (b.name !== 'tavily' || found.results.length) return found;
      // Tavily has no page for it: the free ones may. Its images are left out, they belong to no page.
      const more = await askChain(freeBackends, q, domains, n, deep, usage).catch(() => null);
      return more ?? found;
    } catch (e) {
      lastErr = e;
      // Refused → left alone for its cooldown, longer each time in a row. Other errors → the next one now.
      if (keyed(b.name)) {
        if (e instanceof QuotaError) {
          const wait = (e.monthly ? outOfQuota : rateLimited).refuse(b.name, e.retryAfter);
          console.warn('[search]', b.name, String(e), `left alone for ${Math.round(wait / 60_000)} min${probing ? ' (probe)' : ''}`);
          continue;
        }
        rateLimited.done(b.name);
        outOfQuota.done(b.name);
      }
      if (!(e instanceof Refused) && !/cooling down/.test(String(e))) console.warn('[search]', b.name, String(e));
    }
  }
  throw lastErr ?? new Error('All search backends are exhausted');
}

// ---------------------------------------------------------------------------------------------

type Src = SourceInfo & { category: Category; surprise: number; group: string; aliases?: string[] };

const SOURCES: Src[] = [
  // social
  { id: 'linkedin', name: 'LinkedIn', domain: 'linkedin.com', category: 'social', surprise: 0.2, group: 'social' },
  { id: 'instagram', name: 'Instagram', domain: 'instagram.com', category: 'social', surprise: 0.5, group: 'social' },
  { id: 'facebook', name: 'Facebook', domain: 'facebook.com', category: 'social', surprise: 0.45, group: 'social' },
  { id: 'tiktok', name: 'TikTok', domain: 'tiktok.com', category: 'social', surprise: 0.45, group: 'social' },
  { id: 'x', name: 'X (Twitter)', domain: 'x.com', category: 'social', surprise: 0.45, group: 'social', aliases: ['twitter.com'] },
  { id: 'youtube', name: 'YouTube', domain: 'youtube.com', category: 'social', surprise: 0.4, group: 'social' },
  { id: 'github', name: 'GitHub', domain: 'github.com', category: 'social', surprise: 0.5, group: 'social' },
  { id: 'strava', name: 'Strava', domain: 'strava.com', category: 'social', surprise: 0.85, group: 'social' },
  // old accounts & forums
  { id: 'reddit', name: 'Reddit', domain: 'reddit.com', category: 'old_account', surprise: 0.7, group: 'old' },
  { id: 'pinterest', name: 'Pinterest', domain: 'pinterest.com', category: 'old_account', surprise: 0.6, group: 'old' },
  { id: 'medium', name: 'Medium', domain: 'medium.com', category: 'mention', surprise: 0.4, group: 'old' },
  { id: 'gravatar', name: 'Gravatar', domain: 'gravatar.com', category: 'old_account', surprise: 0.6, group: 'old' },
  { id: 'flickr', name: 'Flickr', domain: 'flickr.com', category: 'photo', surprise: 0.6, group: 'old' },
  { id: 'myspace', name: 'Myspace', domain: 'myspace.com', category: 'old_account', surprise: 0.95, group: 'old' },
  { id: 'archive', name: 'Wayback Machine', domain: 'web.archive.org', category: 'old_account', surprise: 0.85, group: 'old' },
  { id: 'venmo', name: 'Venmo (public)', domain: 'venmo.com', category: 'old_account', surprise: 0.9, group: 'old' },
  { id: 'soundcloud', name: 'SoundCloud', domain: 'soundcloud.com', category: 'old_account', surprise: 0.65, group: 'old' },
  // data brokers
  { id: 'spokeo', name: 'Spokeo', domain: 'spokeo.com', category: 'broker', surprise: 0.92, group: 'brokers' },
  { id: 'whitepages', name: 'Whitepages', domain: 'whitepages.com', category: 'broker', surprise: 0.92, group: 'brokers' },
  { id: 'beenverified', name: 'BeenVerified', domain: 'beenverified.com', category: 'broker', surprise: 0.92, group: 'brokers' },
  { id: 'radaris', name: 'Radaris', domain: 'radaris.com', category: 'broker', surprise: 0.92, group: 'brokers' },
  // PeekYou and ClustrMaps shut down in 2026 — old index entries would be listings that no longer exist.
  { id: 'intelius', name: 'Intelius', domain: 'intelius.com', category: 'broker', surprise: 0.92, group: 'brokers' },
  { id: 'truthfinder', name: 'TruthFinder', domain: 'truthfinder.com', category: 'broker', surprise: 0.92, group: 'brokers' },
  { id: 'instantcheckmate', name: 'Instant Checkmate', domain: 'instantcheckmate.com', category: 'broker', surprise: 0.92, group: 'brokers' },
  { id: 'peoplefinders', name: 'PeopleFinders', domain: 'peoplefinders.com', category: 'broker', surprise: 0.92, group: 'brokers' },
  { id: 'usphonebook', name: 'USPhoneBook', domain: 'usphonebook.com', category: 'broker', surprise: 0.92, group: 'brokers' },
  { id: 'cyberbackgroundchecks', name: 'CyberBackgroundChecks', domain: 'cyberbackgroundchecks.com', category: 'broker', surprise: 0.92, group: 'brokers' },
  { id: 'searchpeoplefree', name: 'SearchPeopleFree', domain: 'searchpeoplefree.com', category: 'broker', surprise: 0.92, group: 'brokers' },
  { id: 'nuwber', name: 'Nuwber', domain: 'nuwber.com', category: 'broker', surprise: 0.9, group: 'brokers' },
  { id: 'truepeoplesearch', name: 'TruePeopleSearch', domain: 'truepeoplesearch.com', category: 'broker', surprise: 0.92, group: 'brokers' },
  { id: 'fastpeoplesearch', name: 'FastPeopleSearch', domain: 'fastpeoplesearch.com', category: 'broker', surprise: 0.92, group: 'brokers' },
  { id: 'mylife', name: 'MyLife', domain: 'mylife.com', category: 'broker', surprise: 0.9, group: 'brokers' },
  { id: 'thatsthem', name: "That's Them", domain: 'thatsthem.com', category: 'broker', surprise: 0.9, group: 'brokers' },
];

// Only searched for an email address: these sites are filed by username, not by a person's name.
const EMAIL_SOURCES: Src[] = [
  { id: 'imgur', name: 'Imgur', domain: 'imgur.com', category: 'photo', surprise: 0.75, group: 'media' },
  { id: 'deviantart', name: 'DeviantArt', domain: 'deviantart.com', category: 'photo', surprise: 0.75, group: 'media' },
  { id: '500px', name: '500px', domain: '500px.com', category: 'photo', surprise: 0.7, group: 'media' },
  { id: 'tumblr', name: 'Tumblr', domain: 'tumblr.com', category: 'old_account', surprise: 0.85, group: 'media' },
  { id: 'aboutme', name: 'About.me', domain: 'about.me', category: 'old_account', surprise: 0.7, group: 'media' },
  { id: 'quora', name: 'Quora', domain: 'quora.com', category: 'old_account', surprise: 0.75, group: 'forums' },
  { id: 'stackoverflow', name: 'Stack Overflow', domain: 'stackoverflow.com', category: 'old_account', surprise: 0.6, group: 'forums' },
  { id: 'hackernews', name: 'Hacker News', domain: 'news.ycombinator.com', category: 'old_account', surprise: 0.75, group: 'forums' },
  { id: 'disqus', name: 'Disqus', domain: 'disqus.com', category: 'old_account', surprise: 0.85, group: 'forums' },
  { id: 'pastebin', name: 'Pastebin', domain: 'pastebin.com', category: 'mention', surprise: 0.95, group: 'forums' },
];
const ALL_SOURCES = [...SOURCES, ...EMAIL_SOURCES];

// Pseudo-sources for the open-web queries (anything not on a known domain).
const WEB: Src = { id: 'web', name: 'Web pages', domain: 'google.com', category: 'mention', surprise: 0.6, group: 'web' };
const NEWS: Src = { id: 'news', name: 'News', domain: 'news.google.com', category: 'mention', surprise: 0.75, group: 'news' };

const GROUPS: { key: string; suffix: string; n: number }[] = [
  { key: 'social', suffix: '', n: 20 },
  { key: 'old', suffix: '', n: 15 },
  { key: 'brokers', suffix: '', n: 15 },
  { key: 'web', suffix: '', n: 15 },
  { key: 'news', suffix: ' news', n: 10 },
];

/** Extra groups for an email address. The username trail lives here: forums, pastes and image hosts. */
const EMAIL_GROUPS: typeof GROUPS = [
  { key: 'forums', suffix: '', n: 15 },
  { key: 'media', suffix: '', n: 15 },
];

const NEWS_HINTS = /(news|post|times|herald|guardian|bbc|err\.ee|delfi|postimees|abc\.net|smh\.com|nytimes|reuters|apnews|cnn|medium\.com\/@)/i;
const IMAGE_HINTS = /\.(jpg|jpeg|png|webp)$|\/photos?\/|images\./i;

const strip = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function nameTokens(name: string) {
  return strip(name).split(/[^a-z]+/).filter((t) => t.length > 1);
}

function decoded(url: string) {
  try {
    return decodeURIComponent(url);
  } catch {
    return url; // a stray % in the address
  }
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasWord = (text: string, word: string) => new RegExp(`(?<![a-z0-9])${escapeRe(word)}(?![a-z0-9])`).test(text);

/** What ties a result to the target: their address, their username, their own domain, or only a name (the riskiest). */
type Tie = 'email' | 'handle' | 'domain' | 'user' | 'name';
type Match = { confidence: Confidence; tie: Tie };

/**
 * Whether a result is about the target, how surely, and on what.
 *   Name: both first and last name are mentioned ('likely').
 *   Email: the address itself or a distinctive username ('sure'); the name it spells out written as one, the person's word
 *   together with their own domain, or a plain username used as one ("/jonathan", "@jonathan") ('likely').
 *   Anything looser is kept as 'possible' (see possiblyTarget) and labelled that way everywhere.
 * Matches on a name alone are then checked against the page itself (namesakeRule).
 */
function mentionsTarget(r: WebResult, tokens: string[], t: EmailTarget | null, v: HandleVariants | null): Match | null {
  const raw = strip(`${r.title} ${r.snippet} ${decoded(r.url)}`);
  const text = raw.replace(/[-_.]/g, ' ');
  if (!t) return text.includes(tokens[0]) && text.includes(tokens[tokens.length - 1]) ? { confidence: 'likely', tie: 'name' } : null;

  if (hasWord(raw, t.email)) return { confidence: 'sure', tie: 'email' };
  const name = spelledName(t, v);
  if (t.handle && t.distinctive) {
    const joined = t.handle.replace(/[._-]/g, ''); // many sites don't allow dots in usernames
    // "john.smith" is distinctive by its dot, but written out it is just the name: only a possible match, like the name itself.
    if (hasWord(raw, t.handle) || (joined.length >= 8 && hasWord(raw, joined))) return commonNameHandle(t, v) ? { confidence: 'possible', tie: 'name' } : { confidence: 'sure', tie: 'handle' };
  }
  // The full name, written as one ("Josh Kelly | Houston Texans" is not "Kelly Houston"). Shared by thousands, it is only possible.
  if (t.nameParts && name && nameSideBySide(raw, [name.first], name.last)) return { confidence: name.common ? 'possible' : 'likely', tie: 'name' };
  if (t.domain && t.person && hasWord(text, t.person) && (hasWord(raw, t.domain) || (t.brand && hasWord(raw, t.brand)))) return { confidence: 'likely', tie: 'domain' };
  // A username, not the "@gmail" of an address or a host name like //jonathan.com
  // (next to a domain of their own, the bare username says too little: "robin")
  if (t.handle && !t.domain && new RegExp(`(?:(?<![a-z0-9._-])@|/)${escapeRe(t.handle)}(?![a-z0-9_-]|\\.[a-z])`).test(raw)) return { confidence: 'likely', tie: 'user' };
  const loose = v ? possiblyTarget(r, raw, v, !!name?.common) : null;
  return loose ? { confidence: 'possible', tie: loose } : null;
}

/** On a site where people have profiles or listings: a page there under a shared name is an account somebody has, not an article. */
function onProfileSite(url: string): boolean {
  const host = hostOf(url);
  return ALL_SOURCES.some((s) => s.id !== 'archive' && (host === s.domain || host.endsWith(`.${s.domain}`) || s.aliases?.some((a) => host === a || host.endsWith(`.${a}`))));
}

/**
 * The last word on a match that rests on a name alone (or on their word next to their domain), read off the page itself:
 *   - a death (obituary, funeral home): never them, they are alive and scanning themselves. Dropped.
 *   - a crime, an arrest, a court case, an accident: a stranger's, unless the name is rare. Then only possible; ranked last.
 *   - a common full name: an article about one of thousands of John Smiths is dropped; a profile or listing under it is
 *     kept as possible, to recognise or not.
 * Matches on the address or the username are theirs whatever the page is about, and are never changed here.
 */
export function namesakeRule(m: Match, r: WebResult, common: boolean): Confidence | null {
  if (m.tie === 'email' || m.tie === 'handle' || m.tie === 'user') return m.confidence;
  const kind = sensitivePage(strip(`${r.title} ${r.snippet}`), r.url);
  if (kind === 'death') return m.tie === 'domain' ? 'possible' : null;
  if (m.tie === 'domain') return kind ? 'possible' : m.confidence;
  if (kind === 'incident') return common ? null : 'possible';
  if (common) return onProfileSite(r.url) ? 'possible' : null;
  return m.confidence;
}

/** The usernames a result shows: @mentions, and the first parts of its address (x.com/joegriffin, reddit.com/user/joegriffin). Letters only. */
function usernamesIn(r: WebResult, raw: string): string[] {
  const at = [...raw.matchAll(/(?<![a-z0-9._-])@([a-z0-9._-]{3,40})/g)].map((m) => m[1]);
  let path: string[] = [];
  try {
    const u = new URL(r.url);
    path = strip(decoded(u.pathname)).split('/').filter(Boolean).slice(0, 3);
    if (PROFILE_HOSTS.some((h) => u.hostname.endsWith(`.${h}`))) path.push(u.hostname.split('.')[0]); // joegriffin.tumblr.com
  } catch {}
  return [...at, ...path].map((s) => s.replace(/[^a-z]/g, ''));
}

/**
 * A page that fits a variant of the address: the username without its digits or dots ("joegriffin" for joegriffin79), a
 * longer or renumbered one on a profile page, or the name it spells out, short forms included ("Joseph Griffin").
 * One shared word (just "Joe", just "Griffin") is never enough. 'name' when it rests on the name alone, 'user' on a username.
 * `common`: the name is shared by thousands ("John Smith"), so a mere initial ("J. Smith") says nothing.
 */
function possiblyTarget(r: WebResult, raw: string, v: HandleVariants, common = false): 'name' | 'user' | null {
  const { base, name, firsts } = v;
  if (name) {
    // Side by side in one phrase, with at most a middle name between them: a page listing "Joe Smith, Amy Griffin" is about
    // neither, and "Josh Kelly | Houston Texans" is not Kelly Houston. In a page's own title the initial is enough: "J. Griffin".
    if (!common && nameSideBySide(strip(r.title), [name[0][0]], name[1])) return 'name';
    if (nameSideBySide(raw, firsts, name[1])) return 'name';
  }
  // The username as it is spelled without its digits ("joe.griffin" for joe.griffin79): for a common name, still just the name.
  if (v.stripped && name && hasWord(raw, v.stripped)) return common ? 'name' : 'user';
  if (!base) return null;
  if (name && hasWord(raw, base)) return common ? 'name' : 'user';
  const users = usernamesIn(r, raw);
  // Two names in a row are rare enough to look for inside a longer username, and so is a long word ("sunnybeach" in "sunnybeach_x").
  // A shorter one ("kmiller84") has to be the whole username, on a site that has them; or stand in the page's title.
  if (name || base.length >= 9) return users.some((u) => u.includes(base)) ? (common ? 'name' : 'user') : null;
  if (base.length >= 7 && (users.includes(base) || hasWord(strip(r.title), base))) return 'user';
  const host = hostOf(r.url);
  return ALL_SOURCES.some((s) => s.category !== 'broker' && (host === s.domain || host.endsWith(`.${s.domain}`))) && users.includes(base) ? 'user' : null;
}

/**
 * The searches for one group of sources: what that kind of site is most likely to index comes first. A deep scan runs all of them.
 * The free scan stays at 8 to 10 in total (web 3, social 2, the rest 1 each), so its one-search groups ask for both spellings of the username at once.
 */
function queriesFor(group: string, name: string, t: EmailTarget | null, v: HandleVariants | null, deep: boolean): string[] {
  if (!t) return [`"${name}"`];
  const exact = `"${t.email}"`;
  const spelled = t.nameParts?.join(' ') ?? v?.name?.join(' ') ?? null;
  const full = spelled ? `"${spelled}"` : null;
  // The same username without its digits: how it is usually written where the plain one was still free.
  const bare = v?.stripped ? `"${v.stripped}"` : null;
  const work = t.person && t.domain ? `"${t.person}" "${t.domain}"` : null;
  const brand = t.person && t.brand ? `"${t.person}" "${t.brand}"` : work;
  // "robin" alone would bring up everyone called Robin; next to their own domain it doesn't.
  const handle = t.handle && (t.distinctive || !t.domain) ? `"${t.handle}"` : null;
  // Many sites don't allow dots or dashes in usernames.
  const joined = t.handle && t.distinctive ? t.handle.replace(/[._-]/g, '') : '';
  const plain = joined.length >= 8 ? `"${joined}"` : null;
  // Pages naming their own domain. Only those that also name the person are kept (mentionsTarget).
  const site = t.domain ? `"${t.domain}"` : null;
  const either = !deep && handle && bare ? `${handle} OR ${bare}` : null;
  const first = (n: number, ...q: (string | null)[]) => [...new Set(q.filter((x): x is string => !!x))].slice(0, deep ? undefined : n);
  switch (group) {
    case 'web':
      return first(3, exact, work, handle, full, bare, site, plain);
    case 'forums': // the address itself turns up in pastes and old posts
      return first(1, either ?? handle ?? brand, exact, bare, plain, full);
    case 'media':
      return first(1, full && `${full} profile photo`, either ?? handle, brand, bare, plain, exact);
    case 'brokers': // filed by name
      return first(1, full, exact);
    case 'news':
      // Newspapers print names, not usernames: without one the free scan spends this search elsewhere.
      return deep || full || work ? first(1, full, work, handle, exact) : [];
    case 'old':
      return first(1, either, handle, full, brand, bare, exact, plain);
    default:
      return first(2, handle, full, brand, bare, exact, plain);
  }
}

/**
 * The queries of a free scan that may use Tavily, best first: the address itself, the username where the profiles are, the full
 * name there, then both on the open web. News comes last, that is what the free backends are good at.
 */
const TAVILY_ORDER = ['web:email', 'social:handle', 'social:name', 'web:handle', 'web:name', 'web:other', 'social:other', 'old:handle', 'brokers:name', 'old:name', 'forums:handle', 'media:handle'];
function tavilyPicks(tasks: { group: string; query: string }[], t: EmailTarget | null, v: HandleVariants | null, budget: number): Set<string> {
  const names = t ? [t.handle, t.handle?.replace(/[._-]/g, ''), v?.stripped].filter((x): x is string => !!x) : [];
  const spelled = t?.nameParts?.join(' ') ?? v?.name?.join(' ');
  const rank = ({ group, query }: { group: string; query: string }) => {
    const kind = !t || (spelled && query.includes(`"${spelled}"`)) ? 'name' : query === `"${t.email}"` ? 'email' : !query.includes('" "') && names.some((h) => query.includes(`"${h}"`)) ? 'handle' : 'other';
    const i = TAVILY_ORDER.indexOf(`${group}:${kind}`);
    return i >= 0 ? i : TAVILY_ORDER.length + (group === 'news' ? 1 : 0);
  };
  return new Set([...tasks].sort((a, b) => rank(a) - rank(b)).slice(0, budget).map((x) => `${x.group}|${x.query}`));
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\.|^m\.|^[a-z]{2}\./, '');
  } catch {
    return '';
  }
}

function sourceFor(url: string, group: string): Src {
  const host = hostOf(url);
  const known = ALL_SOURCES.find((s) => host === s.domain || host.endsWith(`.${s.domain}`) || s.aliases?.some((a) => host === a || host.endsWith(`.${a}`)));
  if (known) return known;
  if (group === 'news' || NEWS_HINTS.test(url)) return { ...NEWS, name: host || 'News', domain: host || NEWS.domain };
  return { ...WEB, name: host || 'Web page', domain: host || WEB.domain, category: IMAGE_HINTS.test(url) ? 'photo' : 'mention' };
}

function cleanTitle(t: string) {
  return t
    .replace(/\s*[|\-–—]\s*(LinkedIn|Facebook|Instagram|TikTok|X|Twitter|YouTube|GitHub|Reddit|Pinterest|Medium|Spokeo|Whitepages|Radaris|Intelius|TruthFinder|PeopleFinders|Nuwber)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

/** LinkedIn results describe a person: "Name - Role - Company | LinkedIn" + "Location: City". */
function personFromLinkedIn(r: WebResult) {
  const parts = cleanTitle(r.title).split(/\s+[-–—]\s+/);
  const headline = parts.slice(1).join(' at ').replace(/\s+at\s+at\s+/g, ' at ').trim() || undefined;
  const loc = r.snippet.match(/Location:\s*([^·|\n.]+?)(?:\s*[·|.]|\s{2}|$)/i)?.[1]?.trim() || r.snippet.match(/\b([A-Z][a-zà-ž]+(?:,\s*[A-Z][a-zà-ž]+)+)\b/)?.[1];
  return { headline, location: loc?.slice(0, 60) };
}

/** A readable title: when the page title is just the person's name, say what kind of page it is. */
function titleFor(r: WebResult, src: Src, tokens: string[]) {
  const t = cleanTitle(r.title);
  if (isEmail(t)) return `Page on ${src.name}`; // it would be shown as "[email hidden]"
  const rest = strip(t).split(/[^a-z]+/).filter((w) => w.length > 1 && !tokens.includes(w));
  if (t && rest.length >= 1) return t;
  if (src.category === 'broker') return `${src.name} listing`;
  if (src.category === 'social' || src.category === 'old_account') return `${src.name} profile`;
  return t || `Page on ${src.name}`;
}

/**
 * We never show contact details (phone numbers, street addresses, emails) — not in the teaser, not in the report.
 * Data-broker listings are shown as "Listed on <broker>" only. Keeps the product a self-check, not a lookup directory.
 */
function sanitize(text: string, src: Src) {
  if (src.category === 'broker') return `Listing found on ${src.name}`;
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email hidden]')
    .replace(/(\+?\d[\d\s().-]{7,}\d)/g, '[number hidden]')
    .replace(/\b\d{1,5}\s+([A-Z][a-z]+\s){1,3}(St|Street|Ave|Avenue|Rd|Road|Blvd|Dr|Drive|Ln|Lane|Ct|Way|Pl|tn|tänav|mnt)\b\.?/g, '[address hidden]')
    .replace(/\s+/g, ' ')
    .trim();
}

const sig = (s: string) => strip(s).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 3);

/** Profile pages that answer "not found" for a username nobody has, so a saved copy means the page existed. */
const PROFILE_PAGES = [
  (h: string) => `github.com/${h}`,
  (h: string) => `medium.com/@${h}`,
  (h: string) => `flickr.com/people/${h}`,
  (h: string) => `myspace.com/${h}`,
  (h: string) => `soundcloud.com/${h}`,
  (h: string) => `about.me/${h}`,
];
const PROFILE_HOSTS = ['tumblr.com', 'wordpress.com', 'blogspot.com'];

/**
 * Deep scan only: asks the Wayback Machine itself for saved copies of the profiles this username would have, and of the
 * address's own domain. Only for a distinctive username; "jonathan" on GitHub is most likely someone else.
 */
async function waybackCopies(t: EmailTarget): Promise<WebResult[]> {
  const pages: { page: string; about: string }[] = [];
  if (t.handle && t.distinctive) {
    const h = t.handle;
    const host = h.replace(/[._]/g, '');
    pages.push(...PROFILE_PAGES.map((p) => ({ page: p(h), about: `A page under the username ${h}` })));
    if (/^[a-z0-9-]+$/.test(host)) pages.push(...PROFILE_HOSTS.map((d) => ({ page: `${host}.${d}`, about: `A page under the username ${host}` })));
  }
  if (t.domain) pages.push({ page: t.domain, about: 'The site your email address belongs to' });
  const found = await Promise.allSettled(
    pages.map(async ({ page, about }): Promise<WebResult | null> => {
      const res = await fetch(`https://archive.org/wayback/available?url=${encodeURIComponent(page)}`, { signal: AbortSignal.timeout(TIMEOUT) });
      if (!res.ok) throw new Error(`wayback ${res.status}`);
      const c = (await res.json())?.archived_snapshots?.closest;
      if (!c?.available || c.status !== '200' || typeof c.url !== 'string') return null;
      const day = /^(\d{4})(\d{2})/.exec(String(c.timestamp));
      const when = day ? new Date(Date.UTC(+day[1], +day[2] - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : null;
      return { url: c.url.replace(/^http:/, 'https:'), title: `Archived copy of ${page}`, snippet: `${about}${when ? `, saved in ${when}` : ''}.`, exact: true };
    }),
  );
  return found.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []));
}

/**
 * How surely a search result is about whoever is searched for (`target`: an email address, or a name), or null when it isn't.
 * The one rule every result of the search goes through.
 */
export function judgeFor(target: string): (r: WebResult) => Confidence | null {
  const name = target.trim();
  const email = isEmail(name) ? parseEmail(name) : null;
  const variants = email ? handleVariants(email) : null;
  const tokens = [...nameTokens(name), ...(variants?.name ?? [])];
  // A name thousands share ("John Smith"): a page that only names it is about one of them.
  const common = !!(email && spelledName(email, variants)?.common);
  return (r) => {
    if (r.exact) return 'sure';
    const m = mentionsTarget(r, tokens, email, variants);
    return m && (email ? namesakeRule(m, r, common) : m.confidence);
  };
}

export const webProvider: SearchProvider = {
  id: 'web',
  isMock: false,
  async *searchPerson(q: SearchQuery): AsyncIterable<SourceEvent> {
    const name = q.name.trim();
    const email = isEmail(name) ? parseEmail(name) : null;
    const variants = email ? handleVariants(email) : null;
    const tokens = [...nameTokens(name), ...(variants?.name ?? [])];
    const label = personName(name) ?? email?.handle ?? name;

    const deep = !!q.deep;
    const sources = email ? ALL_SOURCES : SOURCES;
    const groups = (email ? [...GROUPS, ...EMAIL_GROUPS] : GROUPS).filter((grp) => queriesFor(grp.key, name, email, variants, deep).length);
    const breachSource = email ? [BREACH_SOURCE] : [];

    const plan: SourceInfo[] = [...breachSource, ...sources, WEB, ...(groups.some((grp) => grp.key === 'news') ? [NEWS] : [])].map(({ id, name, domain }) => ({ id, name, domain }));
    yield { type: 'plan', sources: plan };

    const seenUrls = new Set<string>();
    const totalHits = new Map<string, number>();
    const normUrl = (u: string) => {
      try {
        const x = new URL(u);
        return `${x.hostname.replace(/^www\.|^m\./, '')}${x.pathname.replace(/\/$/, '')}`.toLowerCase();
      } catch {
        return u;
      }
    };
    const findings: (Finding & { _text: string; _sure: boolean; _person: string | null })[] = [];
    const people: (Candidate & { _sig: string[] })[] = [];
    let n = 0;
    let possible = 0;

    // Run the groups in parallel, stream each group's sources as it completes.
    let failedGroups = 0;
    // Next to the web search, within their own few seconds. Null = could not be checked.
    // Each is shown the moment it is back, whichever comes first: the first result doesn't wait for the slowest site.
    const direct = directJobs(email, variants, name, q.city);
    type Signal = { kind: 'breaches'; value: Awaited<ReturnType<typeof breachFindings>> } | { kind: 'avatar'; value: Awaited<ReturnType<typeof gravatarFinding>> } | { kind: 'direct'; value: DirectHit[] };
    const signals: Promise<Signal>[] = [
      ...(email ? [breachFindings(email.email).then((value): Signal => ({ kind: 'breaches', value }))] : []),
      ...(email ? [gravatarFinding(email.email).catch(() => null).then((value): Signal => ({ kind: 'avatar', value }))] : []),
      ...direct.jobs.map((p) => p.then((value): Signal => ({ kind: 'direct', value }))),
    ];
    // Most images come from the query as a whole, not from one page. A query that found nothing about this person is left out:
    // its images are of something else. Kept with how surely the query was about them, so the best ones are shown first.
    const images = new Map<string, number>();
    const addImages = (urls: string[] | undefined, rank: number) => urls?.forEach((u) => images.set(u, Math.max(rank, images.get(u) ?? 0)));
    const RANK: Record<Confidence, number> = { sure: 3, likely: 2, possible: 1 };
    // The photos so far, best first, sent again whenever they change: after the first checks and as each group comes in, not
    // only at the end. Same picks as the final list (the last one sent), only earlier.
    let sentImages = '';
    const imagesEvent = (): SourceEvent | null => {
      const urls = [...images].sort((a, b) => b[1] - a[1]).map(([u]) => u).slice(0, MAX_IMAGES);
      const key = urls.join('\n');
      if (!urls.length || key === sentImages) return null;
      sentImages = key;
      return { type: 'images', urls };
    };
    const judge = judgeFor(name);
    // Without a Tavily key there is nothing to ration: every query goes down the whole chain.
    const backends = configuredBackends();
    const rationed = !deep && backends[0].name === 'tavily';
    const usage: Usage = { tavilyLeft: rationed ? freeBudget() : Infinity, tavily: 0, fallback: 0 };
    const picks = tavilyPicks(groups.flatMap((grp) => queriesFor(grp.key, name, email, variants, deep).map((query) => ({ group: grp.key, query }))), email, variants, usage.tavilyLeft);
    const chainFor = (group: string, query: string) => (!rationed || picks.has(`${group}|${query}`) ? backends : freeBackends);
    const runs = groups.map((grp) => {
      const srcs = grp.key === 'web' ? [WEB] : grp.key === 'news' ? [NEWS] : sources.filter((s) => s.group === grp.key);
      const domains = grp.key === 'web' || grp.key === 'news' ? null : srcs.flatMap((s) => [s.domain, ...(s.aliases ?? [])]);
      return {
        grp,
        srcs,
        promise: Promise.allSettled(queriesFor(grp.key, name, email, variants, deep).map((query) => askInOrder(chainFor(grp.key, query), `${query}${grp.suffix}`, domains, deep ? 20 : grp.n, deep, usage))).then(async (all) => {
          const ok = all.filter((x) => x.status === 'fulfilled');
          if (!ok.length) {
            failedGroups++;
            console.warn('[search] group failed', grp.key, String((all[0] as PromiseRejectedResult).reason));
          }
          for (const { value } of ok) {
            let best = 0;
            for (const r of value.results) {
              const match = judge(r);
              if (!match) continue;
              best = Math.max(best, RANK[match]);
              addImages(r.images, RANK[match] + 0.5); // on the matching page itself
            }
            if (best) addImages(value.images, best);
          }
          const results = ok.flatMap((x) => x.value.results);
          return deep && email && grp.key === 'old' ? [...results, ...(await waybackCopies(email))] : results;
        }),
      };
    });

    for (const run of runs) for (const s of run.srcs) yield { type: 'source_start', source: { id: s.id, name: s.name, domain: s.domain } };

    for (const source of breachSource) yield { type: 'source_start', source };
    const waiting = new Map(signals.map((p, i) => [i, p.then((sig) => ({ i, sig }))]));
    while (waiting.size) {
      const { i, sig } = await Promise.race(waiting.values());
      waiting.delete(i);
      if (sig.kind === 'breaches' || sig.kind === 'avatar') {
        const avatar = sig.kind === 'avatar' ? sig.value : null;
        if (avatar?.image) images.set(avatar.image, 10); // theirs for sure, so it comes first
        const drafts = sig.kind === 'breaches' ? (sig.value ?? []) : avatar?.finding ? [avatar.finding] : [];
        for (const d of drafts) {
          const finding: Finding = { ...d, id: `f${++n}`, candidateId: null };
          if (d.sourceDomain === 'gravatar.com' && d.url) seenUrls.add(normUrl(d.url));
          findings.push({ ...finding, _text: '', _sure: true, _person: null });
          if (d.sourceDomain === 'gravatar.com') totalHits.set('gravatar', 1); // reported when its own search is in
          yield { type: 'finding', finding };
        }
        // Not reported as done when it could not be checked: "0" would read as "in no breach".
        if (sig.kind === 'breaches' && sig.value) for (const source of breachSource) yield { type: 'source_done', source, hits: sig.value.length };
      } else {
        // Before any web result is read, so a page both of them found is only listed once.
        for (const { finding: d, image } of sig.value) {
          const key = normUrl(d.url ?? '');
          if (image) addImages([image], RANK[d.confidence ?? 'possible'] + 0.5);
          if (seenUrls.has(key)) continue;
          seenUrls.add(key);
          if (d.confidence === 'possible') possible++;
          const src = sourceFor(d.url ?? '', 'web');
          const sourceId = sources.includes(src) ? src.id : WEB.id;
          totalHits.set(sourceId, (totalHits.get(sourceId) ?? 0) + 1); // reported when its own search is in
          const finding: Finding = { ...d, title: sanitize(d.title, src).slice(0, 140), snippet: sanitize(d.snippet ?? '', src).slice(0, 220) || undefined, id: `f${++n}`, candidateId: null };
          findings.push({ ...finding, _text: `${d.title} ${d.snippet ?? ''}`, _sure: d.confidence === 'sure', _person: null });
          yield { type: 'finding', finding };
        }
      }
      const early = imagesEvent(); // Gravatar's and the accounts' own pictures, as they come
      if (early) yield early;
    }

    /** Findings that did not come from the web search. */
    const free = findings.length;
    const pending = new Map(runs.map((r, i) => [i, r.promise.then((res) => ({ i, res }))]));
    while (pending.size) {
      const { i, res } = await Promise.race(pending.values());
      pending.delete(i);
      const run = runs[i];
      const hitsBySource = new Map<string, number>();

      // Surest first, then most relevant.
      const ranked = res
        .flatMap((r) => {
          const match = judge(r);
          return match ? [{ r, match }] : [];
        })
        .sort((a, b) => RANK[b.match] - RANK[a.match] || (b.r.score ?? 0) - (a.r.score ?? 0));
      for (const { r, match } of ranked) {
        const key = normUrl(r.url);
        if (seenUrls.has(key)) continue;
        if (match === 'possible' && ++possible > MAX_POSSIBLE * (deep ? 2 : 1)) continue;
        seenUrls.add(key);
        const src = sourceFor(r.url, run.grp.key);
        // Open-web queries also return social/broker domains — count those under their real source.
        const sourceId = ALL_SOURCES.includes(src) ? src.id : run.srcs[0].id;
        hitsBySource.set(sourceId, (hitsBySource.get(sourceId) ?? 0) + 1);
        totalHits.set(sourceId, (totalHits.get(sourceId) ?? 0) + 1);

        let person: string | null = null;
        if (src.id === 'linkedin' && /\/in\//.test(r.url)) {
          const p = personFromLinkedIn(r);
          const cand = { id: `c${people.length + 1}`, name: label, location: p.location, headline: p.headline, sources: [src.domain], _sig: sig(`${p.location ?? ''} ${p.headline ?? ''}`) };
          people.push(cand);
          person = cand.id;
        }
        n++;
        findings.push({
          id: `f${n}`,
          candidateId: null,
          category: src.category,
          sourceName: src.name,
          sourceDomain: src.domain,
          title: src.category === 'broker' ? `${src.name} listing` : sanitize(titleFor(r, src, tokens), { ...src, category: 'mention' }),
          snippet: sanitize(r.snippet, src).slice(0, 220) || undefined,
          url: r.url,
          surprise: src.surprise,
          confidence: match,
          _text: `${r.title} ${r.snippet}`,
          _sure: match === 'sure',
          _person: person,
        });
        // Stream it right away (unattributed); it's re-sent with the person attached at the end.
        const { _text, _sure, _person, ...live } = findings[findings.length - 1];
        yield { type: 'finding', finding: live };
      }
      for (const s of run.srcs) yield { type: 'source_done', source: { id: s.id, name: s.name, domain: s.domain }, hits: totalHits.get(s.id) ?? 0 };
      // Hits on a source that belongs to another group (open-web results on social/broker domains)
      for (const sid of hitsBySource.keys()) {
        if (!run.srcs.some((s) => s.id === sid)) {
          const s = ALL_SOURCES.find((x) => x.id === sid);
          if (s) yield { type: 'source_done', source: { id: s.id, name: s.name, domain: s.domain }, hits: totalHits.get(sid) ?? 0 };
        }
      }
      const more = imagesEvent(); // this group's photos (and any added while it was read)
      if (more) yield more;
    }
    console.log(`[search] ${deep ? 'deep' : 'free'} scan: tavily queries=${usage.tavily}, fallback queries=${usage.fallback}, direct lookups=${direct.lookups}`);
    // Every query failed (out of credits / outage): say so — an empty result would wrongly read as "nothing found".
    // The same when nothing came up and half of the search never ran.
    if (failedGroups === runs.length || (findings.length === free && failedGroups * 2 >= runs.length)) throw new SearchUnavailable();
    const last = imagesEvent(); // the final list; nothing to send if it is the one sent with the last group
    if (last) yield last;

    // Attribute findings to people: LinkedIn profile → its own person; others by shared location/employer words.
    if (people.length <= 1) {
      const only = people[0] ?? { id: 'c1', name: label, sources: [] as string[], _sig: [] };
      if (!people.length) people.push(only);
      for (const f of findings) f.candidateId = only.id;
    } else {
      for (const f of findings) {
        if (f._person) {
          f.candidateId = f._person;
          continue;
        }
        // It names their address or username, so it is theirs whichever profile they pick.
        if (f._sure) continue;
        const words = new Set(sig(f._text));
        let best: string | null = null;
        let bestScore = 0;
        for (const p of people) {
          const score = p._sig.filter((w) => words.has(w)).length;
          if (score > bestScore) (best = p.id), (bestScore = score);
        }
        f.candidateId = best; // null = couldn't tell → shown for whoever they pick
      }
    }
    for (const p of people) {
      p.sources = [...new Set(findings.filter((f) => f.candidateId === p.id || f.candidateId === null).map((f) => f.sourceDomain))];
      const { _sig, ...cand } = p;
      yield { type: 'candidate', candidate: cand };
    }
    for (const f of findings) {
      const { _text, _sure, _person, ...finding } = f;
      yield { type: 'finding', finding }; // same id → updates the person it belongs to
    }
    for (const finding of directoryCoverage(findings)) yield { type: 'finding', finding };
    yield { type: 'done' };
  },
};
