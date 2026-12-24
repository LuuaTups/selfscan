import 'server-only';
import type { Category, Finding } from './search/types';
import { exposureScore, isBreach, isCoverage, isPossible, matched, weightOf } from './scoring';
import type { Kind } from './intents';
import { fixFor } from './fixes';
import { rankRows, spreadSites } from './spread';
import { sensitivePage } from './search/namesakes';
import type { Concern } from './config';

export type LockedItem = { id: string; category: Category; sourceName: string; sourceDomain: string; len: number; exposes: Exposes; match: RowLabel; badge: Badge; kind: Kind; /** matched on a similar name or username only */ possible: boolean; /** a directory to rule out, not a match */ coverage: boolean; /** how strongly it is tied to them, see tierOf */ tier: Tier };
/** The label on an evidence card. */
export type Badge = 'Cached photo' | 'Public profile' | 'Breach exposure' | 'Broker index' | 'Archived thread' | 'Archived page' | 'Web trace';
/** The kind of page behind the seal, read off its site and address. */
export type MatchType = 'Archived page' | 'Forum thread' | 'Cached photo' | 'Handle match' | 'People-search listing' | 'Web mention' | 'Public profile' | 'Data breach' | 'Directory to check';
/** What the row says: a match on a similar username or name alone is called that, whatever kind of page it is. */
export const LOOSE_MATCH = 'Name or handle match';
export type RowLabel = MatchType | typeof LOOSE_MATCH;
/** Field-type labels only ("address", "age") — what this kind of page shows, never a value from it. */
export type Exposes = { fields: string[]; usually: boolean };
export type HalfItem = LockedItem & { preview: string | null };
/** The finding the teaser only says exists. No source, kind or title: the type leaves them out so they can't reach the browser by accident. */
export type HiddenItem = Pick<LockedItem, 'id' | 'possible'>;

/** Sealed rows with a source name, on top of `full` and `half`. */
const LOCKED_ROWS = 9;

const ORDER: Category[] = ['broker', 'old_account', 'photo', 'mention', 'social'];

/** What a locked item of each category usually contains (generic, not about this person). */
export const CATEGORY_HINT: Record<Category, string> = {
  broker: 'People-search listing — these usually show age, past addresses and relatives',
  old_account: 'An old account that is still public',
  photo: 'Photos of you that are indexed online',
  mention: 'A page that mentions you',
  social: 'A public social profile',
};

const FIELDS: Record<Category, string[]> = {
  broker: ['address', 'age', 'relatives'],
  old_account: ['profile', 'old posts'],
  photo: ['photos'],
  mention: ['mention', 'page text'],
  social: ['profile', 'bio', 'links'],
};
const FIELDS_BY_DOMAIN: Record<string, string[]> = {
  'usphonebook.com': ['phone', 'address', 'relatives'],
  'linkedin.com': ['profile', 'job history', 'education'],
  'instagram.com': ['profile', 'bio', 'photos'],
  'tiktok.com': ['profile', 'bio', 'videos'],
  'youtube.com': ['channel', 'videos'],
  'github.com': ['profile', 'projects', 'activity'],
  'strava.com': ['profile', 'activity'],
  'reddit.com': ['username', 'posts', 'comments'],
  'pinterest.com': ['profile', 'boards'],
  'gravatar.com': ['profile', 'photo'],
  'venmo.com': ['profile', 'payments'],
  'web.archive.org': ['archived page'],
  'soundcloud.com': ['profile', 'tracks'],
};

/**
 * Looked up from the source and category alone; the finding's title, snippet and url are never read here.
 * Broker listings aren't opened by the scan, so their fields are what that kind of site usually lists.
 */
function exposes(f: Pick<Finding, 'category' | 'sourceDomain' | 'signal'>): Exposes {
  if (isBreach(f)) return { fields: f.signal === 'password_breach' ? ['email address', 'password'] : ['email address'], usually: false };
  return { fields: FIELDS_BY_DOMAIN[f.sourceDomain] ?? FIELDS[f.category], usually: f.category === 'broker' };
}

const FORUMS = new Set(['reddit.com', 'quora.com', 'stackoverflow.com', 'news.ycombinator.com', 'disqus.com']);
/** Sites where people go by their real name, so a hit there isn't a username match. */
const REAL_NAME = new Set(['linkedin.com', 'facebook.com']);

/**
 * How strongly a finding is tied to the person, for the order of the rows (lower first):
 *   0 tied to the address or username: a breach, commits made with the address, an account under their exact username ('sure')
 *   1 a likely match, or one from before confidence was recorded
 *   2 a possible match on a similar name or handle
 *   3 a crime, arrest, court or death page matched on a name alone: maybe theirs, most likely a namesake's. Always last.
 * Only the order changes: every finding stays in the file and in the counts.
 */
export type Tier = 0 | 1 | 2 | 3;
export function tierOf(f: Pick<Finding, 'confidence' | 'signal' | 'title' | 'snippet' | 'url'>): Tier {
  if (isBreach(f) || f.confidence === 'sure') return 0;
  const text = `${f.title} ${f.snippet ?? ''}`.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
  if (sensitivePage(text, f.url)) return 3;
  return isPossible(f) ? 2 : 1;
}

/** The source a row repeats: the site, except for breaches, where each named breach is its own (combined lists share a domain). */
export const siteKey = (f: Pick<Finding, 'signal' | 'sourceDomain' | 'sourceName'>) => (isBreach(f) ? `breach:${f.sourceName}` : f.sourceDomain);

export const kindOf = (f: Pick<Finding, 'category' | 'signal'>): Kind => (isBreach(f) ? 'breach' : f.category);

function badgeOf(f: Finding): Badge {
  if (isBreach(f)) return 'Breach exposure';
  if (f.category === 'broker') return 'Broker index';
  if (f.category === 'photo') return 'Cached photo';
  const type = matchType(f);
  if (type === 'Forum thread') return 'Archived thread';
  if (type === 'Archived page') return 'Archived page';
  return f.category === 'mention' ? 'Web trace' : 'Public profile';
}

export function matchType(f: Finding): MatchType {
  if (isBreach(f)) return 'Data breach';
  if (isCoverage(f)) return 'Directory to check';
  if (f.category === 'broker') return 'People-search listing';
  if (f.sourceDomain === 'web.archive.org') return 'Archived page';
  if (f.category === 'photo') return 'Cached photo';
  if (FORUMS.has(f.sourceDomain) && !/\/(u|user|users|profile|by)[/?]/i.test(f.url ?? '')) return 'Forum thread';
  if (REAL_NAME.has(f.sourceDomain)) return 'Public profile';
  return f.category === 'mention' ? 'Web mention' : 'Handle match';
}

export const lock = (f: Finding): LockedItem => ({
  id: f.id,
  category: f.category,
  sourceName: f.sourceName,
  sourceDomain: f.sourceDomain,
  len: Math.min(42, f.title.length + 8),
  exposes: exposes(f),
  match: isPossible(f) ? LOOSE_MATCH : matchType(f),
  badge: badgeOf(f),
  kind: kindOf(f),
  possible: isPossible(f),
  coverage: isCoverage(f),
  tier: tierOf(f),
});

/**
 * The teaser split. Locked text never leaves the server.
 *  - full: one recognisable finding, fully visible (proves the results are real and about them)
 *  - half: the most surprising non-broker finding — source + first words only (never digits)
 *  - hidden: the most surprising finding that is neither of those. Named nowhere in the teaser, and in no other group
 *  - locked: up to 9 more rows with source names; broker content is never previewed
 *  - more: what is left after those rows (`hidden` is not in it)
 *  - compiledCount: every record in the file, each counted once. `locked` is the start of `rest`, so it is not added again.
 *    `coverage` is the number of people-search sites to rule out: in the file, but never called a match.
 * `rows` is the order of the sealed rows by kind (a breach is its own kind there); every finding of the `lead` kind goes before them.
 */
export function buildTeaser(findings: Finding[], order: Category[] = ORDER, coverage = 0, rows: Kind[] = order, lead?: Kind) {
  const tier = new Map(findings.map((f) => [f.id, tierOf(f)]));
  const t = (f: Finding) => tier.get(f.id) ?? 1;
  // The fully visible one should be recognisable and theirs: a profile tied to them, never a namesake's page if anything else exists.
  // A breach only when nothing but weak matches is left (the breach rows sell the report; they aren't given away).
  const fullRank = (f: Finding) => t(f) + (isBreach(f) ? 1.5 : 0);
  const social = findings.filter((f) => f.category === 'social').sort((a, b) => t(a) - t(b) || a.surprise - b.surprise);
  const bestSocial = social.length && t(social[0]) < 2 ? (social.find((f) => f.sourceDomain === 'linkedin.com' && t(f) === t(social[0])) ?? social[0]) : null;
  const full = bestSocial ?? [...findings].sort((a, b) => fullRank(a) - fullRank(b) || a.surprise - b.surprise)[0] ?? null;

  // The half-visible one: from the category that matters most for why they came (never broker text).
  const halfSrc = [...findings]
    .filter((f) => f.id !== full?.id && f.category !== 'broker')
    .sort((a, b) => t(a) - t(b) || order.indexOf(a.category) - order.indexOf(b.category) || b.surprise - a.surprise)[0];
  let half: HalfItem | null = null;
  if (halfSrc) {
    const words = halfSrc.title.split(/\s+/);
    const preview = /\d/.test(halfSrc.title) || words.length < 3 ? null : words.slice(0, Math.min(4, words.length - 1)).join(' ');
    half = { ...lock(halfSrc), preview };
  }

  const shown = new Set([full?.id, half?.id]);
  // The hidden one is the most surprising of the strongest ones left: never a namesake's page while something of theirs is left.
  const left = findings.filter((f) => !shown.has(f.id)).sort((a, b) => t(a) - t(b) || b.surprise - a.surprise);
  const hidden: HiddenItem | null = left.length ? { id: left[0].id, possible: isPossible(left[0]) } : null;
  // Strongest first; within that a mix of kinds, every source once before any repeats, starting after the visible ones.
  const others = left.slice(1).sort((a, b) => b.surprise - a.surprise);
  const rest = rankRows(others, { kindOf, order: rows, tierOf: t, lead, keyOf: siteKey, shown: [full, halfSrc].flatMap((f) => (f ? [siteKey(f)] : [])) });
  const locked = rest.slice(0, LOCKED_ROWS).map(lock);
  return {
    full,
    half,
    hidden,
    locked,
    rest: rest.map(lock),
    more: rest.length - locked.length,
    compiledCount: Number(!!full) + Number(!!half) + Number(!!hidden) + rest.length + coverage,
  };
}

/** The one row with a real preview always makes the first screen of the list. */
const PREVIEW_WITHIN = 4;

/**
 * The order of the sealed rows on the results page (half, full and locked together). Strongest first (tied to the address or
 * username, then likely, then possible, a namesake's crime or death page last); within that the kinds that matter most for why
 * they came, one of each in turn, and every source once before it repeats. With `lead`, that kind first.
 * Without `lead`, the row with a preview is moved up into the first PREVIEW_WITHIN rows, unless that would put a weaker row above a stronger one.
 */
export function sealedOrder<T extends LockedItem | HalfItem>(items: T[], order: Kind[], lead?: Kind): T[] {
  const out = rankRows(items, { kindOf: (i) => i.kind, order, lead, tierOf: (i) => i.tier, keyOf: (i) => (i.kind === 'breach' ? `breach:${i.sourceName}` : i.sourceDomain) });
  if (lead) return out;
  const at = out.findIndex((i) => 'preview' in i && i.preview);
  if (at >= PREVIEW_WITHIN && out[PREVIEW_WITHIN - 1].tier >= out[at].tier) out.splice(PREVIEW_WITHIN - 1, 0, ...out.splice(at, 1));
  return out;
}

/** The highest-stakes real category, for the "stakes" card at the top of the teaser. */
export function stakes(findings: Finding[], order: Category[] = ORDER) {
  for (const c of order) {
    const items = findings.filter((f) => f.category === c);
    if (items.length) {
      const sources = [...new Map(items.map((f) => [f.sourceDomain, { name: f.sourceName, domain: f.sourceDomain }])).values()];
      return { category: c, count: items.length, sources };
    }
  }
  return null;
}

export const STAKES_LINE: Record<Category, (n: number) => string> = {
  broker: (n) => `${n} people-search site${n > 1 ? 's have' : ' has'} a record that matches you`,
  old_account: (n) => `${n} old account${n > 1 ? 's are' : ' is'} still public`,
  photo: (n) => `${n} photo result${n > 1 ? 's' : ''} of you ${n > 1 ? 'are' : 'is'} indexed`,
  mention: (n) => `${n} page${n > 1 ? 's mention' : ' mentions'} you`,
  social: (n) => `${n} public profile${n > 1 ? 's' : ''} found`,
};

/** One line of the removal plan. Only the source, its category and its score weight go to the browser. */
export type PlanItem = { key: string; ids: string[]; category: Category; name: string; domain: string | null; weight: number; minutes: number };
export type RemovalPlan = { now: number; after: number; /** weight of all findings */ total: number; items: PlanItem[] };

const PLAN_ROWS = 5;
/** Data brokers and old accounts are the plan; photos and profiles fill it up to this many rows, or join it when the score wouldn't move without them. */
const PLAN_MIN = 3;

/**
 * The way out, computed with the same scoring on the person's real findings: which listings and accounts can go, and
 * what the score becomes without them. Shown next to the threat: fear without a clear fix makes people close the page.
 * The results show the two scores only (ScoreSimulator). Past 5 rows the rest is one group row.
 */
export function removalPlan(findings: Finding[]): RemovalPlan | null {
  // A breach can't be taken back, and a directory without a match has no listing to take down.
  const removable = matched(findings).filter((f) => !isBreach(f));
  const of = (c: Category) => removable.filter((f) => f.category === c).sort((a, b) => b.surprise - a.surprise);
  const core = [...spreadSites(of('broker')), ...spreadSites(of('old_account'))];
  const now = exposureScore(findings);
  const without = (gone: Finding[]) => {
    const out = new Set(gone.map((f) => f.id));
    return exposureScore(findings.filter((f) => !out.has(f.id)));
  };
  let picked = [...core, ...[...of('photo'), ...of('social')].slice(0, Math.max(0, PLAN_MIN - core.length))];
  let after = without(picked);
  // The score flattens out near 100: with dozens of results, losing the listings and accounts alone doesn't move it.
  // Then the plan covers the whole footprint, with everything that isn't a listing or an old account behind them.
  if (now - after < 5) {
    const has = new Set(picked.map((f) => f.id));
    picked = [...picked, ...removable.filter((f) => !has.has(f.id)).sort((a, b) => b.surprise - a.surprise)];
    after = without(picked);
  }
  if (!picked.length || now - after < 5) return null;
  const row = (f: Finding): PlanItem => ({ key: f.id, ids: [f.id], category: f.category, name: f.sourceName, domain: f.sourceDomain, weight: weightOf(f), minutes: fixFor(f).minutes });
  const rows = picked.map(row);
  const items = rows.length <= PLAN_ROWS + 1 ? rows : rows.slice(0, PLAN_ROWS);
  const rest = rows.slice(items.length);
  if (rest.length) {
    items.push({
      key: 'rest',
      ids: rest.map((r) => r.key),
      category: rest[0].category, // brokers sort first, so this is the most serious one in the group
      name: `${rest.length} more`,
      domain: null,
      weight: rest.reduce((a, r) => a + r.weight, 0),
      minutes: rest.reduce((a, r) => a + r.minutes, 0),
    });
  }
  return { now, after, total: findings.reduce((a, f) => a + weightOf(f), 0), items };
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const list = (parts: string[]) => (parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`);

/** One sentence about who is looking and what they get, from the real counts. Kinds with nothing found are left out. */
export function concernLine(concern: Concern, counts: Record<Category, number>, total: number): string {
  const brokers = counts.broker ? [count(counts.broker, 'data-broker listing')] : [];
  const some = (c: Category, one: string) => (counts[c] ? [count(counts[c], one)] : []);
  const or = (parts: string[]) => list(parts) || count(total, 'public result');
  switch (concern) {
    case 'job':
      return `A recruiter Googling you before an interview can find ${or([...brokers, ...some('social', 'public profile'), ...some('old_account', 'old account')])} in seconds.`;
    case 'dating':
      return `Someone looking you up before a first date can find ${or([...some('photo', 'photo result'), ...some('social', 'profile'), ...brokers])}.`;
    case 'safety':
      return counts.broker
        ? `Anyone who looks you up can pull up ${brokers[0]} and ${count(total - counts.broker, 'more public result')}, without logging in anywhere.`
        : `Anyone who looks you up can pull up ${count(total, 'public result')}, without logging in anywhere.`;
    default:
      return `Anyone who looks you up can find ${or([...brokers, ...some('old_account', 'old account'), ...some('social', 'public profile')])}.`;
  }
}

// ---- "Who could see this?" ------------------------------------------------------------------
// Four viewpoints on the same real findings. A lens only counts and filters; nothing is added or reworded.

export type LensKey = 'employer' | 'date' | 'scammer' | 'broker';
export type Lens = { key: LensKey; total: number; /** ids of the findings this viewpoint cares about */ ids: string[] };

/** Field types that help someone sound convincing on a call, or turn up in person. */
const SCAM_FIELDS = new Set(['address', 'phone', 'relatives', 'age', 'payments', 'job history', 'activity']);

const LENS_TEST: Record<LensKey, (f: Finding) => boolean> = {
  // A recruiter's or a date's name search brings up people-search listings too (concernLine counts them as well).
  employer: () => true,
  date: (f) => f.category === 'broker' || f.category === 'photo' || f.category === 'old_account' || f.category === 'social',
  scammer: (f) => exposes(f).fields.some((x) => SCAM_FIELDS.has(x)),
  broker: (f) => f.category === 'broker',
};

export function lenses(findings: Finding[]): Lens[] {
  return (Object.keys(LENS_TEST) as LensKey[]).map((key) => {
    const ids = findings.filter(LENS_TEST[key]).map((f) => f.id);
    return { key, total: ids.length, ids };
  });
}

/** Case number shown on the dossier: the tail of the scan's own id, so support can find it. */
export const caseNumber = (scanId: string) => `MR-${scanId.replace(/[^a-z0-9]/gi, '').slice(-8).toUpperCase()}`;
