import { createHash } from 'node:crypto';
import { markUploaded } from '../photos';
import type { Finding } from './types';

// Checks that cost no search credits. They run next to the web search with a short limit, and never throw: a service that is
// slow, down or out of quota returns null ("not checked"), which is not the same as "nothing found" and is never shown as such.

const LIMIT_MS = 4000;
/** An address in hundreds of breaches would bury everything else. The most serious ones are kept. */
export const MAX_BREACHES = 12; // the results say "at least" from here: app/s/[id]/results/summary.ts

type Draft = Omit<Finding, 'id' | 'candidateId'>;

// ---- XposedOrNot: breaches the address is in ---------------------------------------------------
// Free and keyless, but limited per server IP (25 an hour, 100 a day) and its terms ask revenue-earning products for a paid
// plan: https://xposedornot.com/terms. BREACH_CHECK=off switches it off. Their terms also require naming them as the source.

export const BREACH_SOURCE = { id: 'xposedornot', name: 'XposedOrNot breach index', domain: 'xposedornot.com' };

type BreachInfo = { name: string; domain: string; year: string | null; exposed: string[]; passwords: boolean; sensitive: boolean };

const g = globalThis as unknown as { __breaches?: { at: number; list: Map<string, BreachInfo> } };

/** What is known about every breach: the site, the year, what leaked. One request a day for the whole server. */
async function breachCatalog(): Promise<Map<string, BreachInfo> | null> {
  if (g.__breaches && Date.now() - g.__breaches.at < 24 * 3600_000) return g.__breaches.list;
  try {
    const res = await fetch('https://api.xposedornot.com/v1/breaches', { signal: AbortSignal.timeout(LIMIT_MS) });
    if (!res.ok) throw new Error(`breaches ${res.status}`);
    const rows = (await res.json())?.exposedBreaches;
    if (!Array.isArray(rows) || !rows.length) throw new Error('breaches: empty');
    const list = new Map<string, BreachInfo>();
    for (const b of rows) {
      const exposed = (Array.isArray(b.exposedData) ? b.exposedData : []).filter((x: unknown): x is string => typeof x === 'string');
      list.set(String(b.breachID).toLowerCase(), {
        name: String(b.breachID),
        domain: /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(b.domain ?? '') ? String(b.domain).toLowerCase().replace(/^www\./, '') : '',
        year: /^(\d{4})/.exec(String(b.breachedDate ?? ''))?.[1] ?? null,
        exposed,
        passwords: exposed.some((x: string) => /password/i.test(x)),
        sensitive: b.sensitive === true,
      });
    }
    g.__breaches = { at: Date.now(), list };
    return list;
  } catch (e) {
    console.warn('[signals] breach catalog', String(e));
    return g.__breaches?.list ?? null; // yesterday's is better than none
  }
}

/**
 * The breaches this address is in. [] = checked and in none, null = could not be checked.
 * Nobody proves an address is theirs before a scan, so breaches flagged sensitive (health, adult sites) are never named; when
 * we can't tell which those are, only the number is given.
 */
export async function breachFindings(email: string): Promise<Draft[] | null> {
  return (await cachedCheck(email))?.found ?? null;
}

/**
 * Stable ids (XposedOrNot's breach names, lower-cased) of every breach the address is in, sensitive ones included, to compare
 * one check with the next (lib/leak-alerts.ts). Same cache, limits and meaning as breachFindings: [] = in none, null = could
 * not be checked.
 */
export async function breachKeys(email: string): Promise<string[] | null> {
  return (await cachedCheck(email))?.keys ?? null;
}

export type NamedBreach = { name: string; domain: string; year: string | null; exposed: string[] };

/** What may be said about these breaches in an email: sensitive ones, and any we know nothing about, only as a count. */
export async function describeBreaches(keys: string[]): Promise<{ named: NamedBreach[]; unnamed: number }> {
  const catalog = await breachCatalog();
  const named: NamedBreach[] = [];
  for (const k of keys) {
    const info = catalog?.get(k);
    if (info && !info.sensitive) named.push({ name: info.name, domain: info.domain, year: info.year, exposed: info.exposed });
  }
  return { named, unnamed: keys.length - named.length };
}

type Checked = { found: Draft[]; keys: string[] };

async function cachedCheck(email: string): Promise<Checked | null> {
  if (process.env.BREACH_CHECK === 'off') return null;
  const had = recent.get(email);
  if (had && Date.now() - had.at < 6 * 3600_000) return had;
  const found = await checkBreaches(email);
  if (found) {
    if (recent.size > 500) recent.clear();
    recent.set(email, { at: Date.now(), ...found });
  }
  return found;
}

/** The deep scan after a payment asks again within minutes: that shouldn't cost a second check of the daily 100. */
const recent = new Map<string, Checked & { at: number }>();

async function checkBreaches(email: string): Promise<Checked | null> {
  const r = await checkBreachList(email);
  return r && { found: r.drafts, keys: r.names.map((n) => n.toLowerCase()) };
}

async function checkBreachList(email: string): Promise<{ drafts: Draft[]; names: string[] } | null> {
  const none = { drafts: [], names: [] };
  try {
    const [res, catalog] = await Promise.all([
      fetch(`https://api.xposedornot.com/v1/check-email/${encodeURIComponent(email)}`, { signal: AbortSignal.timeout(LIMIT_MS) }),
      breachCatalog(),
    ]);
    if (res.status === 404) return none;
    if (!res.ok) throw new Error(`check-email ${res.status}`);
    const body = await res.json();
    if (/not found/i.test(String(body?.Error ?? ''))) return none;
    if (!Array.isArray(body?.breaches)) throw new Error('check-email: unexpected answer');
    const names = [...new Set((body.breaches as unknown[]).flat().filter((x): x is string => typeof x === 'string' && !!x))];
    if (!names.length) return none;

    const base = { surprise: 0.97, confidence: 'sure' as const, url: 'https://xposedornot.com/' };
    if (!catalog)
      return { names, drafts: [{ ...base, category: 'mention', signal: 'breach', sourceName: 'XposedOrNot', sourceDomain: BREACH_SOURCE.domain, title: `Your email is in ${names.length} known data breach${names.length === 1 ? '' : 'es'}`, snippet: 'Source: XposedOrNot. Open the site and search your address to see which ones.' }] };

    const drafts = names
      .flatMap((name) => {
        const info = catalog.get(name.toLowerCase());
        return info && !info.sensitive ? [{ name, info }] : [];
      })
      .sort((a, b) => Number(b.info.passwords) - Number(a.info.passwords) || Number(!!b.info.domain) - Number(!!a.info.domain) || (b.info.year ?? '').localeCompare(a.info.year ?? ''))
      .slice(0, MAX_BREACHES)
      .map(({ name, info }): Draft => ({
        ...base,
        // A leak of one site's own database means the address had an account there. A combined list has no site of its own.
        category: info.domain ? 'old_account' : 'mention',
        signal: info.passwords ? 'password_breach' : 'breach',
        sourceName: name,
        sourceDomain: info.domain || BREACH_SOURCE.domain,
        title: `${name} data breach${info.year ? ` (${info.year})` : ''}`,
        snippet: `Your email address is in this breach.${info.exposed.length ? ` The leaked data included: ${info.exposed.slice(0, 6).join(', ').toLowerCase()}.` : ''} Source: XposedOrNot.`,
        surprise: info.passwords ? 0.99 : 0.95,
      }));
    return { drafts, names };
  } catch (e) {
    console.warn('[signals] breach check', String(e));
    return null;
  }
}

// ---- Gravatar: the public photo and profile behind the address ----------------------------------

/** Gravatar only ever gets the MD5 of the address, which is how it files its public photos. */
export async function gravatarFinding(email: string): Promise<{ finding: Draft | null; image: string | null } | null> {
  const hash = createHash('md5').update(email.trim().toLowerCase()).digest('hex');
  const image = `https://www.gravatar.com/avatar/${hash}?d=404&s=256`;
  const [photo, profile] = await Promise.allSettled([
    fetch(image, { method: 'HEAD', signal: AbortSignal.timeout(LIMIT_MS) }),
    fetch(`https://www.gravatar.com/${hash}.json`, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; self-scan)' }, signal: AbortSignal.timeout(LIMIT_MS) }),
  ]);
  if (photo.status === 'rejected' && profile.status === 'rejected') return null;
  const hasPhoto = photo.status === 'fulfilled' && photo.value.ok && (photo.value.headers.get('content-type') ?? '').startsWith('image/');
  let entry: { displayName?: unknown; accounts?: unknown } | null = null;
  if (profile.status === 'fulfilled' && profile.value.ok) entry = (await profile.value.json().catch(() => null))?.entry?.[0] ?? null;
  if (!hasPhoto && !entry) return { finding: null, image: null };
  const linked = Array.isArray(entry?.accounts) ? entry.accounts.length : 0;
  return {
    // ?d=404 answers with an image only when one was uploaded, so this one is a real picture and not a generated avatar.
    image: hasPhoto ? markUploaded(image) : null,
    finding: {
      category: hasPhoto ? 'photo' : 'old_account',
      sourceName: 'Gravatar',
      sourceDomain: 'gravatar.com',
      title: hasPhoto ? 'Profile photo filed under your email address' : 'Public profile filed under your email address',
      snippet: `${hasPhoto ? 'Any site that has your address can load this photo.' : 'Anyone who has your address can open this profile.'}${linked ? ` The profile links ${linked} other account${linked === 1 ? '' : 's'}.` : ''}`,
      url: entry ? `https://gravatar.com/${hash}` : image,
      surprise: 0.9,
      confidence: 'sure',
    },
  };
}

// ---- People-search directories: coverage, not a match -------------------------------------------
// True of the site, never a claim about the person: they publish consumer records and only take someone out when asked. The scan
// could not open a listing, so each is marked `signal: 'coverage'`: it isn't counted as a finding about the person anywhere that
// matters (alerts, reminder mails, removal requests).

const DIRECTORIES: { name: string; domain: string; title: string; by: string }[] = [
  { name: 'Whitepages', domain: 'whitepages.com', title: 'Whitepages — public directory index', by: 'name, phone number or address' },
  { name: 'Spokeo', domain: 'spokeo.com', title: 'Spokeo — email & alias index', by: 'name, email, phone number or address' },
  { name: 'BeenVerified', domain: 'beenverified.com', title: 'BeenVerified — background-report index', by: 'name, email, phone number or address' },
  { name: 'Intelius', domain: 'intelius.com', title: 'Intelius — people-search index', by: 'name, phone number or address' },
  { name: 'Radaris', domain: 'radaris.com', title: 'Radaris — public-records index', by: 'name, phone number or address' },
  { name: 'TruePeopleSearch', domain: 'truepeoplesearch.com', title: 'TruePeopleSearch — free people directory', by: 'name, phone number or address' },
];

/** The directories no listing was matched on, as sites to rule out. */
export function directoryCoverage(found: Pick<Finding, 'sourceDomain' | 'signal'>[]): Finding[] {
  const matched = new Set(found.filter((f) => f.signal !== 'coverage').map((f) => f.sourceDomain));
  return DIRECTORIES.filter((d) => !matched.has(d.domain)).map((d) => ({
    id: `dir_${d.domain.split('.')[0]}`,
    candidateId: null,
    category: 'broker',
    signal: 'coverage',
    sourceName: d.name,
    sourceDomain: d.domain,
    title: d.title,
    snippet: `${d.name} publishes consumer records, mostly from the US, that anyone can look up by ${d.by}. We have not matched a listing to you: search yourself there to rule it out. If you are listed, you have to opt out and verify it yourself.`,
    url: `https://www.${d.domain}/`,
    surprise: 0.3,
  }));
}
