import { isEmail, parseEmail, personName } from '../target';
import type { Candidate, Category, Finding, SearchProvider, SearchQuery, SourceEvent, SourceInfo } from './types';

// Deterministic mock: the same name always produces the same results, streamed with realistic timing.
// MOCK_SPEED=10 makes it 10× faster (handy for testing).

type MockSource = SourceInfo & { category: Category; hitRate: number };

const SOURCES: MockSource[] = [
  { id: 'google', name: 'Google', domain: 'google.com', category: 'mention', hitRate: 0.95 },
  { id: 'linkedin', name: 'LinkedIn', domain: 'linkedin.com', category: 'social', hitRate: 0.8 },
  { id: 'instagram', name: 'Instagram', domain: 'instagram.com', category: 'social', hitRate: 0.75 },
  { id: 'facebook', name: 'Facebook', domain: 'facebook.com', category: 'social', hitRate: 0.7 },
  { id: 'tiktok', name: 'TikTok', domain: 'tiktok.com', category: 'social', hitRate: 0.45 },
  { id: 'x', name: 'X (Twitter)', domain: 'x.com', category: 'social', hitRate: 0.5 },
  { id: 'github', name: 'GitHub', domain: 'github.com', category: 'social', hitRate: 0.3 },
  { id: 'youtube', name: 'YouTube', domain: 'youtube.com', category: 'social', hitRate: 0.35 },
  { id: 'reddit', name: 'Reddit', domain: 'reddit.com', category: 'old_account', hitRate: 0.4 },
  { id: 'pinterest', name: 'Pinterest', domain: 'pinterest.com', category: 'old_account', hitRate: 0.35 },
  { id: 'gravatar', name: 'Gravatar', domain: 'gravatar.com', category: 'old_account', hitRate: 0.3 },
  { id: 'myspace', name: 'Myspace', domain: 'myspace.com', category: 'old_account', hitRate: 0.25 },
  { id: 'flickr', name: 'Flickr', domain: 'flickr.com', category: 'photo', hitRate: 0.3 },
  { id: 'gimages', name: 'Google Images', domain: 'images.google.com', category: 'photo', hitRate: 0.8 },
  { id: 'strava', name: 'Strava', domain: 'strava.com', category: 'social', hitRate: 0.3 },
  { id: 'news', name: 'News archives', domain: 'news.google.com', category: 'mention', hitRate: 0.4 },
  { id: 'medium', name: 'Medium', domain: 'medium.com', category: 'mention', hitRate: 0.2 },
  { id: 'spokeo', name: 'Spokeo', domain: 'spokeo.com', category: 'broker', hitRate: 0.6 },
  { id: 'whitepages', name: 'Whitepages', domain: 'whitepages.com', category: 'broker', hitRate: 0.55 },
  { id: 'beenverified', name: 'BeenVerified', domain: 'beenverified.com', category: 'broker', hitRate: 0.45 },
  { id: 'radaris', name: 'Radaris', domain: 'radaris.com', category: 'broker', hitRate: 0.5 },
  { id: 'intelius', name: 'Intelius', domain: 'intelius.com', category: 'broker', hitRate: 0.4 },
  { id: 'archive', name: 'Wayback Machine', domain: 'web.archive.org', category: 'old_account', hitRate: 0.3 },
  { id: 'venmo', name: 'Venmo (public)', domain: 'venmo.com', category: 'old_account', hitRate: 0.25 },
];

const CITIES = ['Austin, TX', 'Manchester, UK', 'Toronto, ON', 'Melbourne, VIC', 'Denver, CO', 'Dublin', 'Auckland'];
const JOBS = ['Product Manager', 'Nurse', 'Software Engineer', 'Teacher', 'Sales Lead', 'Designer', 'Electrician', 'Student'];
const COMPANIES = ['Northwind', 'Acme Health', 'Globex', 'Initech', 'Blue Harbor', 'Summit Group'];

function seeded(str: string) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const pick = <T,>(r: () => number, arr: T[]) => arr[Math.floor(r() * arr.length)];
const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((res, rej) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      rej(new Error('aborted'));
    });
  });

function handle(name: string, r: () => number) {
  if (isEmail(name)) return parseEmail(name).handle ?? 'user';
  const parts = name.toLowerCase().normalize('NFD').replace(/[^a-z\s]/g, '').split(/\s+/).filter(Boolean);
  const first = parts[0] || 'user';
  const last = parts[parts.length - 1] || '';
  const forms = [`${first}${last}`, `${first}.${last}`, `${first}_${last}${Math.floor(r() * 99)}`, `${first[0]}${last}`];
  return pick(r, forms);
}

function findingFor(src: MockSource, q: SearchQuery, cand: Candidate, r: () => number, n: number): Omit<Finding, 'id' | 'candidateId'> {
  const h = handle(q.name, r);
  const year = 2008 + Math.floor(r() * 12);
  const city = cand.location || pick(r, CITIES);
  const base = { category: src.category, sourceName: src.name, sourceDomain: src.domain };
  const url = `https://example.com/mock/${src.id}/${h}-${n}`;
  switch (src.id) {
    case 'linkedin':
      return { ...base, title: `Profile: ${cand.headline}`, snippet: `${Math.floor(120 + r() * 380)} connections · ${city}`, url, surprise: 0.2 };
    case 'instagram':
      return { ...base, title: `@${h}`, snippet: `Public account · ${Math.floor(20 + r() * 600)} posts · location tags on ${Math.floor(3 + r() * 30)} posts`, url, surprise: 0.55 };
    case 'facebook':
      return { ...base, title: `Facebook profile`, snippet: `Friends list visible · hometown listed as ${city}`, url, surprise: 0.45 };
    case 'tiktok':
      return { ...base, title: `@${h} on TikTok`, snippet: `${Math.floor(r() * 90)} public videos`, url, surprise: 0.4 };
    case 'x':
      return { ...base, title: `@${h} on X`, snippet: `Oldest public post: ${year}`, url, surprise: 0.5 };
    case 'github':
      return { ...base, title: `github.com/${h}`, snippet: `Commit history exposes an email address`, url, surprise: 0.6 };
    case 'youtube':
      return { ...base, title: `YouTube channel`, snippet: `${Math.floor(1 + r() * 40)} uploads, oldest from ${year}`, url, surprise: 0.4 };
    case 'reddit':
      return { ...base, title: `u/${h}`, snippet: `Account since ${year} · posts in local city subreddit`, url, surprise: 0.7 };
    case 'pinterest':
      return { ...base, title: `Pinterest boards`, snippet: `Board "Wedding ideas" created ${year}`, url, surprise: 0.65 };
    case 'gravatar':
      return { ...base, title: `Gravatar profile`, snippet: `Same photo used across ${Math.floor(2 + r() * 6)} sites`, url, surprise: 0.6 };
    case 'myspace':
      return { ...base, title: `Myspace profile from ${2006 + Math.floor(r() * 4)}`, snippet: `Profile song and top 8 still public`, url, surprise: 0.95 };
    case 'flickr':
      return { ...base, title: `Tagged in ${Math.floor(1 + r() * 9)} photos`, snippet: `Album: "${city} meetup ${year}"`, url, surprise: 0.6 };
    case 'gimages':
      return { ...base, title: `${Math.floor(2 + r() * 14)} photos indexed`, snippet: `Includes a profile photo reused on ${Math.floor(2 + r() * 4)} sites`, url, surprise: 0.5 };
    case 'strava':
      return { ...base, title: `Public running routes`, snippet: `Most runs start from the same street`, url, surprise: 0.9 };
    case 'news':
      return { ...base, title: `Named in a ${city.split(',')[0]} news story (${year + 6})`, snippet: `Local community article`, url, surprise: 0.75 };
    case 'medium':
      return { ...base, title: `Author page on Medium`, snippet: `${Math.floor(1 + r() * 6)} posts`, url, surprise: 0.35 };
    case 'google':
      return { ...base, title: isEmail(q.name) ? `Your email's trail on page 1 of Google` : `Your name on page 1 of Google`, snippet: `${Math.floor(3 + r() * 9)} results point to you`, url, surprise: 0.3 };
    case 'archive':
      return { ...base, title: `Archived personal page (${year})`, snippet: `A deleted page is still saved in the archive`, url, surprise: 0.85 };
    case 'venmo':
      return { ...base, title: `Public Venmo transactions`, snippet: `${Math.floor(3 + r() * 40)} public payments with emoji notes`, url, surprise: 0.9 };
    default: // brokers
      return {
        ...base,
        title: `${src.name} listing`,
        snippet: `Age range, ${Math.floor(1 + r() * 4)} past addresses, ${Math.floor(1 + r() * 5)} possible relatives`,
        url,
        surprise: 0.85 + r() * 0.1,
      };
  }
}

export const mockProvider: SearchProvider = {
  id: 'mock',
  isMock: true,
  async *searchPerson(q: SearchQuery, signal?: AbortSignal): AsyncIterable<SourceEvent> {
    const speed = Math.max(0.1, Number(process.env.MOCK_SPEED || 1));
    const r = seeded(q.name.trim().toLowerCase());
    const sources = SOURCES.slice();

    yield { type: 'plan', sources: sources.map(({ id, name, domain }) => ({ id, name, domain })) };

    // 2–4 people share this name; the first one is "you" (matches the city if given).
    // An email address belongs to one person.
    const nCand = isEmail(q.name) ? 1 : 2 + Math.floor(r() * 3);
    const cands: Candidate[] = [];
    for (let i = 0; i < nCand; i++) {
      cands.push({
        id: `c${i + 1}`,
        name: personName(q.name.trim()) ?? handle(q.name.trim(), r),
        location: i === 0 && q.city ? q.city : pick(r, CITIES),
        headline: `${pick(r, JOBS)} at ${pick(r, COMPANIES)}`,
        sources: [],
      });
    }
    let n = 0;
    const announced = new Set<string>();

    for (const src of sources) {
      const info = { id: src.id, name: src.name, domain: src.domain };
      yield { type: 'source_start', source: info };
      await sleep((500 + r() * 900) / speed, signal);

      let hits = 0;
      for (const cand of cands) {
        const isYou = cand.id === 'c1';
        const rate = src.hitRate * (isYou ? 1 : 0.35);
        if (r() < rate) {
          if (!cand.sources.includes(src.domain)) cand.sources.push(src.domain);
          hits++;
          n++;
          const f = findingFor(src, q, cand, r, n);
          yield { type: 'finding', finding: { ...f, id: `f${n}`, candidateId: cand.id } };
        }
      }
      // Candidates are announced once they have at least 2 sources (like a real clustering step).
      for (const cand of cands) {
        if (cand.sources.length >= 2 && !announced.has(cand.id)) {
          announced.add(cand.id);
          yield { type: 'candidate', candidate: { ...cand } };
        }
      }
      yield { type: 'source_done', source: info, hits };
    }
    // Make sure every candidate that got any hit is announced.
    for (const cand of cands) {
      if (cand.sources.length >= 1 && !announced.has(cand.id)) yield { type: 'candidate', candidate: { ...cand } };
    }
    yield { type: 'done' };
  },
};
