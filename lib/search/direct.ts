import type { HandleVariants } from '../handles';
import { photoUrl } from '../photos';
import type { EmailTarget } from '../target';
import { decodeEntities } from './free';
import type { Finding } from './types';

// Accounts asked for by address, username or name at the site itself. Like ./signals.ts: no search credits, a short limit, and
// never throws. A site that is down or out of quota gives nothing ("not checked").

const LIMIT_MS = 5000;
const MAX_REPOS = 5;
const MAX_NAMESAKES = 3;

/** `image` belongs to the account the finding is about. Texts still have to go through web.ts → sanitize. */
export type DirectHit = { finding: Omit<Finding, 'id' | 'candidateId'>; image: string | null };

const g = globalThis as unknown as { __directPaused?: Map<string, number> };
const paused = (g.__directPaused ??= new Map());

/** The answer as JSON, null for "doesn't exist" (404). Throws when it could not be checked, and leaves a site that refuses alone for a while. */
async function ask(service: string, url: string, headers: Record<string, string> = {}): Promise<any> {
  if ((paused.get(service) ?? 0) > Date.now()) throw new Error('paused');
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; self-scan)', ...headers }, signal: AbortSignal.timeout(LIMIT_MS) });
  if (res.status === 404) return null;
  if (res.status === 403 || res.status === 429) {
    const reset = res.headers.get('x-ratelimit-remaining') === '0' ? Number(res.headers.get('x-ratelimit-reset')) * 1000 - Date.now() : 0;
    const wait = Math.max(Number(res.headers.get('retry-after')) * 1000 || 0, reset || 0, 60_000);
    paused.set(service, Date.now() + Math.min(wait, 60 * 60_000));
  }
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

const GITHUB = { Accept: 'application/vnd.github+json' };
const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

/** Someone without a picture gets a generated pattern: a PNG of a few kB, where a photo is a JPEG or a lot bigger. */
async function githubPhoto(v: unknown): Promise<string | null> {
  const url = photoUrl(v);
  if (!url) return null;
  try {
    const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(2000) });
    const type = res.headers.get('content-type') ?? '';
    const size = Number(res.headers.get('content-length'));
    return res.ok && type.startsWith('image/') && !(type === 'image/png' && size < 6000) ? url : null;
  } catch {
    return null;
  }
}

/** Public commits made with this address: one finding for each repository. */
async function githubCommits(email: string): Promise<DirectHit[]> {
  const body = await ask('github-search', `https://api.github.com/search/commits?q=${encodeURIComponent(`author-email:${email}`)}&per_page=50`, GITHUB);
  const repos = new Map<string, string | null>();
  const commits = new Set<string>(); // a fork repeats the commits of the original
  for (const c of Array.isArray(body?.items) ? body.items : []) {
    const repo = text(c.repository?.full_name);
    if (!repo || c.repository?.private || text(c.commit?.author?.email).toLowerCase() !== email) continue;
    const known = commits.has(c.sha);
    commits.add(c.sha);
    if (known || repos.has(repo) || repos.size >= MAX_REPOS) continue;
    repos.set(repo, c.author?.avatar_url ?? null);
  }
  const photos = new Map(await Promise.all([...new Set(repos.values())].map(async (a) => [a, await githubPhoto(a)] as const)));
  return [...repos].map(([repo, avatar]) => ({
    image: photos.get(avatar) ?? null,
    finding: {
      category: 'mention',
      sourceName: 'GitHub',
      sourceDomain: 'github.com',
      title: `Commits in ${repo}`,
      snippet: 'Public commits on GitHub were made with your email address. Anyone can read it in the history of this project.',
      url: `https://github.com/${repo}`,
      surprise: 0.85,
      confidence: 'sure',
    },
  }));
}

type Handle = { name: string; confidence: 'sure' | 'possible' };

async function githubUser({ name, confidence }: Handle): Promise<DirectHit[]> {
  if (!/^[a-z0-9](-?[a-z0-9]){0,38}$/.test(name)) return [];
  const u = await ask('github', `https://api.github.com/users/${name}`, GITHUB);
  if (!u?.login || u.type === 'Organization') return [];
  const about = [text(u.name), text(u.bio), text(u.location)].filter(Boolean).join(' · ');
  return [
    {
      image: await githubPhoto(u.avatar_url),
      finding: {
        category: 'social',
        sourceName: 'GitHub',
        sourceDomain: 'github.com',
        title: `GitHub profile @${u.login}`,
        snippet: about || `A public GitHub account under this username${/^\d{4}/.test(u.created_at ?? '') ? `, opened in ${u.created_at.slice(0, 4)}` : ''}.`,
        url: `https://github.com/${u.login}`,
        surprise: 0.5,
        confidence,
      },
    },
  ];
}

async function wordpressBlog({ name, confidence }: Handle): Promise<DirectHit[]> {
  if (!/^[a-z0-9]{4,50}$/.test(name)) return [];
  const site = await ask('wordpress', `https://public-api.wordpress.com/rest/v1.1/sites/${name}.wordpress.com`);
  if (!site?.ID || site.is_private || site.is_coming_soon) return [];
  const title = decodeEntities(text(site.name));
  return [
    {
      image: null,
      finding: {
        category: 'old_account',
        sourceName: 'WordPress.com',
        sourceDomain: 'wordpress.com',
        title: title ? `WordPress blog: ${title}` : `WordPress blog ${name}.wordpress.com`,
        snippet: decodeEntities(text(site.description)) || 'A public blog under this username.',
        url: `https://${name}.wordpress.com/`,
        surprise: 0.8,
        confidence,
      },
    },
  ];
}

const words = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^\p{L}\d]+/u).filter(Boolean).join(' ');

/** Stack Overflow accounts under exactly this name. Others share it, so without the right city it is no more than possible. */
async function stackOverflowUsers(name: string, city?: string): Promise<DirectHit[]> {
  const body = await ask('stackexchange', `https://api.stackexchange.com/2.3/users?inname=${encodeURIComponent(name)}&site=stackoverflow&order=desc&sort=reputation&pagesize=30`);
  if (body?.backoff || body?.quota_remaining === 0) paused.set('stackexchange', Date.now() + (body.quota_remaining === 0 ? 3600 : Number(body.backoff)) * 1000);
  if (!Array.isArray(body?.items)) return [];
  const near = (u: any) => !!city && !!words(city) && ` ${words(decodeEntities(text(u.location)))} `.includes(` ${words(city)} `);
  return body.items
    .filter((u: any) => words(decodeEntities(text(u.display_name))) === words(name) && /^https:\/\/stackoverflow\.com\/users\//.test(u.link ?? ''))
    .sort((a: any, b: any) => Number(near(b)) - Number(near(a)))
    .slice(0, MAX_NAMESAKES)
    .map((u: any): DirectHit => {
      const location = decodeEntities(text(u.location));
      return {
        image: photoUrl(u.profile_image), // generated Gravatar pictures are refused there
        finding: {
          category: 'old_account',
          sourceName: 'Stack Overflow',
          sourceDomain: 'stackoverflow.com',
          title: `Stack Overflow account of ${decodeEntities(text(u.display_name))}`,
          snippet: `A public account under this name${location ? `, location ${location}` : ''}.`,
          url: u.link,
          surprise: 0.6,
          confidence: near(u) ? 'likely' : 'possible',
        },
      };
    });
}

/**
 * The usernames worth asking for. Their own, distinctive one is theirs ('sure'), also written without the dots a site doesn't
 * allow. Without its digits it is only a variant that somebody else may have ('possible': see Confidence in ./types.ts).
 */
function handlesFor(t: EmailTarget, v: HandleVariants | null, allowed: RegExp): Handle[] {
  if (!t.handle || !t.distinctive) return [];
  const spell = (h: string) => {
    const s = h.replace(allowed, '');
    return s === h || s.length >= 8 ? s : null; // the same minimum as web.ts → mentionsTarget
  };
  const own = spell(t.handle);
  const variant = v?.stripped ? spell(v.stripped) : null;
  return [...(own ? [{ name: own, confidence: 'sure' as const }] : []), ...(variant && variant !== own ? [{ name: variant, confidence: 'possible' as const }] : [])];
}

/** All of them at once. `lookups` = how many sites were asked. */
export async function directLookups(t: EmailTarget | null, v: HandleVariants | null, name: string, city?: string): Promise<{ hits: DirectHit[]; lookups: number }> {
  const jobs: [string, Promise<DirectHit[]>][] = [];
  if (t) {
    jobs.push(['github commits', githubCommits(t.email)]);
    for (const h of handlesFor(t, v, /[^a-z0-9-]/g)) jobs.push(['github user', githubUser(h)]);
    for (const h of handlesFor(t, v, /[^a-z0-9]/g)) jobs.push(['wordpress', wordpressBlog(h)]);
  }
  const full = t ? (t.nameParts ?? v?.name)?.join(' ') : name;
  if (full && words(full).includes(' ')) jobs.push(['stack overflow', stackOverflowUsers(full, city)]);
  const done = await Promise.allSettled(jobs.map(([, p]) => p));
  done.forEach((d, i) => d.status === 'rejected' && console.warn('[direct] not checked:', jobs[i][0], d.reason instanceof Error ? d.reason.message : ''));
  return { hits: done.flatMap((d) => (d.status === 'fulfilled' ? d.value : [])), lookups: jobs.length };
}
