import type { HandleVariants } from '../handles';
import { namesMatch } from '../namematch';
import { photoUrl } from '../photos';
import type { EmailTarget } from '../target';
import { decodeEntities } from './free';
import { retryAfterMs, TtlCache } from './limits';
import { commonNameHandle, spelledName } from './namesakes';
import type { Finding } from './types';

// Accounts asked for by address, username or name at the site itself. Like ./signals.ts: no search credits, a short limit, and
// never throws. A site that is down or out of quota gives nothing ("not checked").

const LIMIT_MS = 5000;
const MAX_REPOS = 5;
/** Accounts under exactly the name: more than two of the same name are other people, not more of them. */
const MAX_NAMESAKES = 2;

/** `image` belongs to the account the finding is about. Texts still have to go through web.ts → sanitize. */
export type DirectHit = { finding: Omit<Finding, 'id' | 'candidateId'>; image: string | null };

const g = globalThis as unknown as { __directPaused?: Map<string, number>; __directCache?: TtlCache<unknown> };
const paused = (g.__directPaused ??= new Map());
/** The same lookup again within minutes (a second scan of the address, the deep scan right after a payment) is not asked again. */
const cache = (g.__directCache ??= new TtlCache<unknown>(500));
const FOUND_TTL = 15 * 60_000;
const NONE_TTL = 5 * 60_000;

type AskOpts = { headers?: Record<string, string>; /** statuses that mean "doesn't exist" besides 404 */ missing?: number[]; as?: 'json' | 'text' };

/**
 * The answer (JSON, or text), null for "doesn't exist" (404). Throws when it could not be checked, and leaves a site that
 * refuses alone for as long as it asks (Retry-After, its rate-limit reset), at least a minute.
 */
async function ask(service: string, url: string, o: AskOpts = {}): Promise<any> {
  return cache.once(`${service} ${url}`, (v) => (v == null ? NONE_TTL : FOUND_TTL), async () => {
    if ((paused.get(service) ?? 0) > Date.now()) throw new Error('paused');
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; self-scan)', ...o.headers }, signal: AbortSignal.timeout(LIMIT_MS) });
    if (res.status === 404 || o.missing?.includes(res.status)) return null;
    if (res.status === 403 || res.status === 429) {
      const reset = res.headers.get('x-ratelimit-remaining') === '0' ? Number(res.headers.get('x-ratelimit-reset')) * 1000 - Date.now() : 0;
      const wait = Math.max(retryAfterMs(res.headers.get('retry-after')) ?? 0, reset || 0, 60_000);
      paused.set(service, Date.now() + Math.min(wait, 60 * 60_000));
    }
    if (!res.ok) throw new Error(String(res.status));
    return o.as === 'text' ? res.text() : res.json();
  });
}

/** For the tests: forget what was asked and who paused us. */
export function resetDirect() {
  cache.clear();
  paused.clear();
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
  const body = await ask('github-search', `https://api.github.com/search/commits?q=${encodeURIComponent(`author-email:${email}`)}&per_page=50`, { headers: GITHUB });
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

type Handle = { name: string; confidence: 'sure' | 'possible'; /** the full name the address spells out, to compare with the profile's */ person?: string; /** their own username, not a variant of it */ own?: boolean };

/**
 * The confidence of an account found by username, once its own display name is read: an account under "alexmercer" that says
 * it is "Sam Taylor" belongs to somebody else with that username, so it is only possible.
 */
export function profileConfidence(h: Handle, displayName: string): 'sure' | 'possible' {
  if (h.confidence !== 'sure' || !h.person) return h.confidence;
  const shown = displayName.trim();
  // A display name of two words or more that is not their name. One word ("Alex", "mercer") says nothing either way.
  return shown.split(/\s+/).filter((w) => /\p{L}{2,}/u.test(w)).length >= 2 && !namesMatch(h.person, shown) ? 'possible' : 'sure';
}

async function githubUser({ name, confidence, person }: Handle): Promise<DirectHit[]> {
  if (!/^[a-z0-9](-?[a-z0-9]){0,38}$/.test(name)) return [];
  const u = await ask('github', `https://api.github.com/users/${name}`, { headers: GITHUB });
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
        confidence: profileConfidence({ name, confidence, person }, text(u.name)),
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
  // "john.smith" written as "johnsmith" is the name of thousands of people: whoever has that account, it is only possible.
  const mine = commonNameHandle(t, v) ? ('possible' as const) : ('sure' as const);
  const n = spelledName(t, v);
  const person = n ? `${n.first} ${n.last}` : undefined;
  return [...(own ? [{ name: own, confidence: mine, person, own: true }] : []), ...(variant && variant !== own ? [{ name: variant, confidence: 'possible' as const, person }] : [])];
}

// ---- More accounts, asked for at the site itself ---------------------------------------------------------------------
// Each answers without a key, says plainly whether an account exists, and was checked to answer from a server (24.12.2026).
// Left out for now: Codeberg and Lichess (block or rate-limit servers), Reddit (403), DuckDuckGo, Mojeek and Bing's web feed
// (captcha, 403, empty), Marginalia and GDELT (non-commercial licence or no answer).

const year = (v: unknown) => {
  const d = typeof v === 'number' ? new Date(v * (v < 1e11 ? 1000 : 1)) : new Date(String(v ?? ''));
  const y = d.getUTCFullYear();
  return Number.isFinite(y) && y > 1995 && y <= new Date().getUTCFullYear() ? y : null;
};
const since = (v: unknown) => {
  const y = year(v);
  return y ? `, opened in ${y}` : '';
};

/** Public PGP keys that carry this address, on the keyserver network (keyserver.ubuntu.com, where the old SKS pool lives on). Keys there are never deleted. */
async function pgpKeys(email: string): Promise<DirectHit[]> {
  const url = `https://keyserver.ubuntu.com/pks/lookup?search=${encodeURIComponent(email)}&op=index&options=mr&exact=on`;
  const body: string | null = await ask('keyserver', url, { as: 'text' });
  if (!body) return [];
  const keys: { created: number | null }[] = [];
  let current: { created: number | null; mine: boolean } | null = null;
  for (const line of body.split('\n')) {
    const f = line.split(':');
    if (f[0] === 'pub') {
      if (current?.mine) keys.push(current);
      current = { created: Number(f[4]) || null, mine: false };
    } else if (f[0] === 'uid' && current) {
      let uid = f[1] ?? '';
      try {
        uid = decodeURIComponent(uid);
      } catch {}
      if (uid.toLowerCase().includes(`<${email}>`) || uid.toLowerCase().trim() === email || uid.toLowerCase().split(/\s+/).includes(email)) current.mine = true;
    }
  }
  if (current?.mine) keys.push(current);
  if (!keys.length) return [];
  const first = keys.map((k) => year(k.created)).filter((y): y is number => !!y).sort()[0];
  return [
    {
      image: null,
      finding: {
        category: 'mention',
        sourceName: 'PGP keyserver',
        sourceDomain: 'keyserver.ubuntu.com',
        title: keys.length === 1 ? 'Public PGP key with your email address' : `${keys.length} public PGP keys with your email address`,
        snippet: `Published on the public keyserver network${first ? ` in ${first}` : ''}. Anyone can look up the address and the name on ${keys.length === 1 ? 'it' : 'them'}, and keys there are never deleted.`,
        url: `https://keyserver.ubuntu.com/pks/lookup?search=${encodeURIComponent(email)}&op=index`,
        surprise: 0.8,
        confidence: 'sure',
      },
    },
  ];
}

/** GitHub accounts that show this address on their public profile. */
async function githubEmailUsers(email: string): Promise<DirectHit[]> {
  const body = await ask('github-search', `https://api.github.com/search/users?q=${encodeURIComponent(`${email} in:email`)}&per_page=3`, { headers: GITHUB });
  const users = (Array.isArray(body?.items) ? body.items : []).filter((u: any) => /^[A-Za-z0-9-]{1,39}$/.test(u?.login ?? '')).slice(0, 2);
  return Promise.all(
    users.map(async (u: any): Promise<DirectHit> => ({
      image: await githubPhoto(u.avatar_url),
      finding: {
        category: 'social',
        sourceName: 'GitHub',
        sourceDomain: 'github.com',
        title: `GitHub profile @${u.login}`,
        snippet: 'This GitHub account shows your email address on its public profile.',
        url: `https://github.com/${u.login}`,
        surprise: 0.6,
        confidence: 'sure',
      },
    })),
  );
}

/** An account looked up by username, as a finding. `shown`: the name the account itself displays, compared with theirs. */
function account(h: Handle, a: { site: string; domain: string; category: 'social' | 'old_account'; title: string; snippet: string; url: string; surprise: number; shown?: string; image?: string | null }): DirectHit {
  return {
    image: a.image ?? null,
    finding: { category: a.category, sourceName: a.site, sourceDomain: a.domain, title: a.title, snippet: a.snippet, url: a.url, surprise: a.surprise, confidence: profileConfidence(h, a.shown ?? '') },
  };
}

async function gitlabUser(h: Handle): Promise<DirectHit[]> {
  if (!/^[a-z0-9][a-z0-9_.-]{1,254}$/.test(h.name)) return [];
  const list = await ask('gitlab', `https://gitlab.com/api/v4/users?username=${encodeURIComponent(h.name)}`);
  const u = Array.isArray(list) ? list.find((x: any) => String(x?.username ?? '').toLowerCase() === h.name && x.state === 'active') : null;
  if (!u) return [];
  const name = text(u.name);
  return [account(h, { site: 'GitLab', domain: 'gitlab.com', category: 'social', title: `GitLab profile @${text(u.username)}`, snippet: name ? `A public GitLab account: ${name}.` : 'A public GitLab account under this username.', url: `https://gitlab.com/${text(u.username)}`, surprise: 0.55, shown: name })];
}

async function keybaseUser(h: Handle): Promise<DirectHit[]> {
  if (!/^[a-z0-9_]{2,16}$/.test(h.name)) return [];
  const body = await ask('keybase', `https://keybase.io/_/api/1.0/user/lookup.json?usernames=${encodeURIComponent(h.name)}&fields=basics,profile,proofs_summary`);
  const u = Array.isArray(body?.them) ? body.them[0] : null;
  if (!u?.basics?.username || String(u.basics.username).toLowerCase() !== h.name) return [];
  const name = text(u.profile?.full_name);
  const proofs = Array.isArray(u.proofs_summary?.all) ? u.proofs_summary.all.length : 0;
  return [
    account(h, {
      site: 'Keybase',
      domain: 'keybase.io',
      category: 'old_account',
      title: `Keybase profile ${text(u.basics.username)}`,
      snippet: `A public Keybase profile${name ? ` of ${name}` : ''}${since(u.basics.ctime)}.${proofs ? ` It links ${proofs} other account${proofs === 1 ? '' : 's'} to this username.` : ''}`,
      url: `https://keybase.io/${text(u.basics.username)}`,
      surprise: 0.75,
      shown: name,
    }),
  ];
}

async function dockerHubUser(h: Handle): Promise<DirectHit[]> {
  if (!/^[a-z0-9]{4,30}$/.test(h.name)) return [];
  const u = await ask('dockerhub', `https://hub.docker.com/v2/users/${h.name}/`);
  if (!u?.username || String(u.username).toLowerCase() !== h.name || u.type === 'Organization') return [];
  const name = text(u.full_name);
  return [account(h, { site: 'Docker Hub', domain: 'hub.docker.com', category: 'old_account', title: `Docker Hub account ${text(u.username)}`, snippet: `A public Docker Hub account${name ? ` of ${name}` : ''}${since(u.date_joined)}.`, url: `https://hub.docker.com/u/${text(u.username)}`, surprise: 0.6, shown: name })];
}

async function chessUser(h: Handle): Promise<DirectHit[]> {
  if (!/^[a-z0-9_-]{3,25}$/.test(h.name)) return [];
  const u = await ask('chess.com', `https://api.chess.com/pub/player/${h.name}`);
  if (!u?.username || String(u.username).toLowerCase() !== h.name || /^closed/.test(String(u.status ?? ''))) return [];
  const name = text(u.name);
  return [account(h, { site: 'Chess.com', domain: 'chess.com', category: 'old_account', title: `Chess.com member ${text(u.username)}`, snippet: `A public Chess.com profile${name ? ` of ${name}` : ''}${since(u.joined)}.`, url: `https://www.chess.com/member/${text(u.username)}`, surprise: 0.7, shown: name })];
}

async function hackerNewsUser(h: Handle): Promise<DirectHit[]> {
  if (!/^[a-z0-9_-]{2,15}$/.test(h.name)) return [];
  const u = await ask('hackernews', `https://hacker-news.firebaseio.com/v0/user/${h.name}.json`);
  if (!u?.id || u.id !== h.name) return [];
  return [account(h, { site: 'Hacker News', domain: 'news.ycombinator.com', category: 'old_account', title: `Hacker News account ${u.id}`, snippet: `A public Hacker News account${since(u.created)}. Its comments and posts stay readable by anyone.`, url: `https://news.ycombinator.com/user?id=${u.id}`, surprise: 0.75 })];
}

async function mastodonUser(h: Handle): Promise<DirectHit[]> {
  if (!/^[a-z0-9_]{1,30}$/.test(h.name)) return [];
  const u = await ask('mastodon', `https://mastodon.social/api/v1/accounts/lookup?acct=${encodeURIComponent(h.name)}`);
  if (!u?.username || String(u.username).toLowerCase() !== h.name || u.suspended) return [];
  const name = text(u.display_name);
  const avatar = /\/missing\.png$/.test(String(u.avatar_static ?? '')) ? null : photoUrl(u.avatar_static);
  // Not "@user@mastodon.social": that reads as an email address and is shown as "[email hidden]".
  return [account(h, { site: 'Mastodon', domain: 'mastodon.social', category: 'social', title: `Mastodon profile @${text(u.username)} on mastodon.social`, snippet: `A public Mastodon profile${name ? ` of ${name}` : ''}${since(u.created_at)}.`, url: `https://mastodon.social/@${text(u.username)}`, surprise: 0.5, shown: name, image: avatar })];
}

async function blueskyUser(h: Handle): Promise<DirectHit[]> {
  if (!/^[a-z0-9]([a-z0-9-]{1,61}[a-z0-9])?$/.test(h.name)) return [];
  // An unknown handle is a 400 "Profile not found" there.
  const u = await ask('bluesky', `https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${h.name}.bsky.social`, { missing: [400] });
  if (!u?.handle || String(u.handle).toLowerCase() !== `${h.name}.bsky.social`) return [];
  const name = text(u.displayName);
  const posts = Number(u.postsCount) || 0;
  return [account(h, { site: 'Bluesky', domain: 'bsky.app', category: 'social', title: `Bluesky profile @${text(u.handle)}`, snippet: `A public Bluesky profile${name ? ` of ${name}` : ''}${since(u.createdAt)}${posts ? `, ${posts} post${posts === 1 ? '' : 's'}` : ''}.`, url: `https://bsky.app/profile/${text(u.handle)}`, surprise: 0.45, shown: name, image: photoUrl(u.avatar) })];
}

/** A lookup that never throws: a site that is down or refuses gives nothing, and says so in the log. */
const settle = (label: string, p: Promise<DirectHit[]>) =>
  p.catch((e) => {
    console.warn('[direct] not checked:', label, e instanceof Error ? e.message : '');
    return [] as DirectHit[];
  });

/**
 * Every lookup, each its own promise so the scan can show each one as it comes back. `lookups` = how many sites are asked.
 * Never throws.
 */
export function directJobs(t: EmailTarget | null, v: HandleVariants | null, name: string, city?: string): { jobs: Promise<DirectHit[]>[]; lookups: number } {
  const jobs: [string, Promise<DirectHit[]>][] = [];
  if (t) {
    jobs.push(['github commits', githubCommits(t.email)]);
    // The account that shows the address, and the one under the username: one row when they are the same account.
    const byName = handlesFor(t, v, /[^a-z0-9-]/g).map((h) => githubUser(h));
    jobs.push([
      'github',
      Promise.all([githubEmailUsers(t.email).catch(() => [] as DirectHit[]), ...byName.map((p) => p.catch(() => [] as DirectHit[]))]).then((all) => {
        const seen = new Set<string>();
        return all.flat().filter((x) => !seen.has(x.finding.url!.toLowerCase()) && !!seen.add(x.finding.url!.toLowerCase()));
      }),
    ]);
    for (const h of handlesFor(t, v, /[^a-z0-9]/g)) jobs.push(['wordpress', wordpressBlog(h)]);
    jobs.push(['pgp keys', pgpKeys(t.email)]);
    // Their own username only, not its variants: on these sites a variant is mostly somebody else.
    const own = (allowed: RegExp) => handlesFor(t, v, allowed).find((h) => h.own);
    const lookups: [string, RegExp, (h: Handle) => Promise<DirectHit[]>][] = [
      ['gitlab', /[^a-z0-9_.-]/g, gitlabUser],
      ['keybase', /[^a-z0-9_]/g, keybaseUser],
      ['docker hub', /[^a-z0-9]/g, dockerHubUser],
      ['chess.com', /[^a-z0-9_-]/g, chessUser],
      ['hacker news', /[^a-z0-9_-]/g, hackerNewsUser],
      ['mastodon', /[^a-z0-9_]/g, mastodonUser],
      ['bluesky', /[^a-z0-9-]/g, blueskyUser],
    ];
    for (const [label, allowed, fn] of lookups) {
      const h = own(allowed);
      if (h) jobs.push([label, fn(h)]);
    }
  }
  const full = t ? (t.nameParts ?? v?.name)?.join(' ') : name;
  // Under a common name ("John Smith") the accounts of that name are other people's: not asked for at all.
  const shared = t ? !!spelledName(t, v)?.common : false;
  if (full && words(full).includes(' ') && !shared) jobs.push(['stack overflow', stackOverflowUsers(full, city)]);
  return { jobs: jobs.map(([label, p]) => settle(label, p)), lookups: jobs.length };
}

/** All of them at once. `lookups` = how many sites were asked. */
export async function directLookups(t: EmailTarget | null, v: HandleVariants | null, name: string, city?: string): Promise<{ hits: DirectHit[]; lookups: number }> {
  const { jobs, lookups } = directJobs(t, v, name, city);
  return { hits: (await Promise.all(jobs)).flat(), lookups };
}
