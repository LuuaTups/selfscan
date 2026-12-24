import 'server-only';
import type { Category, Finding } from '@/lib/search/types';
import type { Concern } from '@/lib/config';
import type { Focus, Kind } from '@/lib/intents';
import { MAX_BREACHES } from '@/lib/search/signals';
import type { Tally } from '@/lib/outcome';
import { kindOf } from '@/lib/view';

/**
 * What the top of the results says. Every number is counted from this scan and a kind with nothing found is never named.
 * Blunt, but only about what was found. A people-search site nothing was matched on is "to check", never "found".
 */

export type Tone = 'danger' | 'warn' | 'silver';

const s = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);

/** The status above the score. "Publicly exposed" needs at least one result that is theirs for sure. */
export function riskBadge(score: number, t: Tally): { label: string; tone: Tone } {
  if (t.sure > 0) return { label: score >= 60 ? 'Publicly exposed' : 'Exposure detected', tone: score >= 60 ? 'danger' : 'warn' };
  if (t.found > 0 || t.images > 0) return { label: 'Possible exposure', tone: 'warn' };
  return { label: 'Not ruled out', tone: 'warn' };
}

const WHO: Record<Concern, string> = { dating: 'Your date can open', job: 'Recruiters can open', safety: 'Any stranger can open', curious: 'Anyone can open' };

/** " 3 of them included passwords." */
/** The scan keeps the most serious ones only, so a full list may be cut short. */
const capped = (t: Tally) => t.breaches >= MAX_BREACHES;
const withPasswords = (t: Tally) => (t.passwords === 0 ? '' : t.breaches === 1 ? ' It included passwords.' : capped(t) ? ` At least ${t.passwords} of them included passwords.` : t.passwords === t.breaches ? ' All of them included passwords.' : ` ${t.passwords} of them included passwords.`);
const inBreaches = (t: Tally) => `Your email is in ${capped(t) ? 'at least ' : ''}${t.breaches} known data ${s(t.breaches, 'breach', 'breaches')}.`;
const openTraces = (t: Tally) => `${t.pages} public ${s(t.pages, 'trace')}`;

/** The answer to what the ad asked, or null when this scan has nothing on it. */
function answer(focus: Focus, t: Tally): { title: string; line: string } | null {
  switch (focus) {
    case 'photos':
      return t.images
        ? { title: `Your search brings up ${t.images} indexed ${s(t.images, 'photo')}.`, line: 'Anyone who looks you up can open them, save them and post them again. Unlock to see every one, sharp, with its link.' }
        : null;
    case 'accounts':
      return t.accounts
        ? { title: `${t.accounts} ${s(t.accounts, 'account trace')} ${s(t.accounts, 'matches', 'match')} your email or username.`, line: `Forgotten sign-ups keep your data until you close them.${t.breaches ? ` ${t.breaches} of the sites behind your address ${s(t.breaches, 'has', 'have')} already been breached.` : ''}` }
        : null;
    case 'leaks':
      return t.breaches ? { title: inBreaches(t), line: `${withPasswords(t).trim() || 'Anyone holding the leaked file has your address.'} If you still use an old password anywhere, change it today.` } : null;
    case 'chats':
      return t.threads
        ? { title: `${t.threads} old ${s(t.threads, 'thread or page', 'threads and pages')} ${s(t.threads, 'matches', 'match')} you.`, line: 'Comments and posts stay searchable long after you stop reading them. Open to anyone, no login.' }
        : null;
    case 'brokers':
      return t.brokers
        ? { title: `${t.brokers} people-search ${s(t.brokers, 'record')} ${s(t.brokers, 'matches', 'match')} you.`, line: 'These sites usually list age, addresses and relatives. They only take you out when you ask.' }
        : null;
  }
}

/** Said first when the ad's question came up empty: straight, then what was found instead. */
const EMPTY: Record<Focus, string> = {
  photos: 'No photo came up on the first pass.',
  accounts: 'No open account came up on the first pass.',
  leaks: 'Your email came up in no breach we can check.',
  chats: 'No old thread came up on the first pass.',
  brokers: 'No broker listing matched you on the first pass.',
};

/**
 * The ads that frame a situation rather than ask about one kind (lib/intents.ts → the ?intent= values without a FOCUS): their
 * headline over the open pages this scan found. Only used when there are some (t.pages > 0); every number is this scan's.
 */
const INTENT_TITLE: Record<string, (t: Tally) => string> = {
  date: (t) => `Your date can open ${openTraces(t)} on you tonight.`,
  recruiter: (t) => `Recruiters can open ${openTraces(t)} on you right now.`,
  scam: (t) => (t.brokers ? `Getting scam calls? ${t.brokers} people-search ${s(t.brokers, 'record')} ${s(t.brokers, 'matches', 'match')} you.` : `Anyone calling you can pull up ${openTraces(t)} on you.`),
  old: (t) => (t.openAccounts ? `${t.openAccounts} old ${s(t.openAccounts, 'account trace')} still ${s(t.openAccounts, 'leads', 'lead')} back to you.` : `${openTraces(t)} from your past ${s(t.pages, 'is', 'are')} still online.`),
  self: (t) => `The internet still has ${openTraces(t)} on you.`,
};

export type CopyVariant = 'control' | 'curiosity';
type Part = { n: number; one: string; many: string; plus?: boolean };

/**
 * What this scan matched, by kind, in counts that don't overlap: photos, open accounts, leaks, people-search records, other pages.
 * A kind with nothing found is left out. Used by the conv_copy_v1 'curiosity' arm to name exactly what is sealed.
 */
export function matchedParts(t: Tally): Part[] {
  const other = Math.max(0, t.pages - t.openAccounts - t.brokers);
  const all: Part[] = [
    { n: t.images, one: 'photo', many: 'photos' },
    { n: t.openAccounts, one: 'account', many: 'accounts' },
    { n: t.breaches, one: 'leak', many: 'leaks', plus: capped(t) },
    { n: t.brokers, one: 'broker record', many: 'broker records' },
    { n: other, one: 'page', many: 'pages' },
  ];
  return all.filter((x) => x.n > 0);
}
/** "3 photos, 2 accounts & 1 leak" — the first `max` kinds. */
export function partsLine(parts: Part[], max = 3): string {
  const words = parts.slice(0, max).map((x) => `${x.n}${x.plus ? '+' : ''} ${s(x.n, x.one, x.many)}`);
  return words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} & ${words[words.length - 1]}`;
}

/**
 * The main unlock button's words. 'curiosity' names what is sealed; with nothing matched both arms read the same.
 * Kept to two lines on a 390px phone together with the price: up to two kinds are named, three or more become one count
 * ("Reveal all 9 matches"), the same items the headline names.
 */
export function unlockLabel(t: Tally, variant: CopyVariant): string {
  const parts = matchedParts(t);
  if (variant !== 'curiosity' || !parts.length) return 'Unlock full report';
  if (parts.length <= 2) return `Reveal ${partsLine(parts)}`;
  const n = parts.reduce((a, x) => a + x.n, 0);
  return `Reveal all ${n}${parts.some((x) => x.plus) ? '+' : ''} matches`;
}

/** Headline and line at the top. `breachChecked`: the breach index answered, so "in none" is a real answer. */
export function hero(t: Tally, concern: Concern | null, focus: Focus | null, breachChecked: boolean, intent: string | null = null, variant: CopyVariant = 'control'): { title: string; line: string } {
  const base = heroControl(t, concern, focus, breachChecked, intent);
  const parts = matchedParts(t);
  // The 'curiosity' arm: the exact kinds and counts sealed in this report as the headline, the framing of their ad as the line.
  if (variant === 'curiosity' && parts.length) return { title: `Your search matched ${partsLine(parts)}.`, line: `${base.title} Unlock to see each one, with its exact link.` };
  return base;
}

function heroControl(t: Tally, concern: Concern | null, focus: Focus | null, breachChecked: boolean, intent: string | null): { title: string; line: string } {
  const direct = focus && answer(focus, t);
  if (direct) return direct;
  const lead = !focus ? '' : focus === 'leaks' && !breachChecked ? 'The breach index did not answer this time. ' : `${EMPTY[focus]} `;
  const framed = !focus && intent ? INTENT_TITLE[intent] : undefined;
  if (t.pages)
    return {
      title: framed ? framed(t) : `${WHO[concern ?? 'curious']} ${openTraces(t)} right now.`,
      line: `${lead}${t.breaches ? `${inBreaches(t)}${withPasswords(t)} ` : ''}${isMostlySure(t) ? 'Anyone searching you can pull this up in seconds.' : 'Anyone searching a name or username like yours can pull this up in seconds.'}`,
    };
  if (t.breaches) return { title: inBreaches(t), line: `${lead}${withPasswords(t).trim() || 'Anyone holding the leaked file has your address.'} Old logins are the first thing strangers try.` };
  if (t.images) return { title: `Your search brings up ${t.images} indexed ${s(t.images, 'photo')}.`, line: `${lead}No open page matched you on the first pass. Unlock to see every one, sharp, with its link.` };
  if (!t.directories) return { title: 'The surface is quiet. The archives are not checked yet.', line: `${lead}No open page matched you on the first pass. Saved copies, old forums and image hosts are searched when you unlock.` };
  return {
    title: `${t.directories} people-search ${s(t.directories, 'site')} could still list you.`,
    line: `${focus && focus !== 'leaks' ? lead : `${lead}No open page matched you on the first pass. `}These sites publish records on millions of people and only take you out when you ask.`,
  };
}
const isMostlySure = (t: Tally) => t.sure * 2 >= t.found;

/** How "results found" is made up: the parts add up to it, and a site to check is never mixed in. */
export function breakdown(t: Tally): string {
  const parts = [t.sure ? `${t.sure} on your email, username or name` : '', t.possible ? `${t.possible} on a similar one` : ''].filter(Boolean);
  return [
    parts.length > 1 ? `${t.found} results: ${parts.join(' + ')}` : t.found ? `${t.found} matched${parts[0].slice(String(t.found).length)}` : '',
    t.directories ? `${t.directories} broker ${s(t.directories, 'site')} to rule out` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

export type Stat = { n: number; label: string; tone: Tone; /** the scan stops counting here: "12+" */ plus?: boolean };

/**
 * The figures next to the score. `found` holds matches only: a people-search site to rule out is never added to it, it has
 * its own figure. A kind with nothing found is left out, and with no match at all the first figure is what was searched.
 */
export function stats(t: Tally, sources: number): Stat[] {
  const all: Stat[] = [
    { n: t.found, label: s(t.found, 'result found', 'results found'), tone: 'silver' },
    { n: t.images, label: s(t.images, 'indexed photo'), tone: 'silver' },
    { n: t.breaches, label: s(t.breaches, 'data breach', 'data breaches'), tone: 'danger', plus: capped(t) },
    { n: t.brokers, label: s(t.brokers, 'broker listing'), tone: 'danger' },
  ];
  const real = all.filter((x) => x.n > 0);
  if (t.directories && real.length < 4) real.push({ n: t.directories, label: s(t.directories, 'broker to check', 'brokers to check'), tone: 'silver' });
  if (sources && real.length < 2) real.push({ n: sources, label: s(sources, 'source searched', 'sources searched'), tone: 'silver' });
  return real;
}

export type Stake = { kind: Kind; category: Category; count: number; title: string; sites: { name: string; domain: string }[]; more: number; why: string };

const TITLE: Record<Kind, [string, string]> = {
  breach: ['data breach with your email', 'data breaches with your email'],
  photo: ['page on a photo site', 'pages on photo sites'],
  social: ['indexed profile', 'indexed profiles'],
  old_account: ['old account or saved page', 'old accounts & saved pages'],
  broker: ['people-search record', 'people-search records'],
  mention: ['page with your trail', 'pages with your trail'],
};
/** What that kind of page means for the reason they came. True of the kind, never a claim about this one. */
const WHY: Record<Concern, Record<Kind, string>> = {
  dating: {
    breach: 'A leak shows which sites you signed up for.',
    photo: 'The first thing a date looks for.',
    social: 'Opened before you say hello.',
    old_account: 'Who you were years ago, one tap away.',
    broker: 'These sites usually list age, addresses and relatives.',
    mention: 'Read before you get to tell it yourself.',
  },
  job: {
    breach: 'One reused password can open your work accounts too.',
    photo: 'Seen before your CV is.',
    social: 'The first tab a recruiter opens.',
    old_account: 'Old posts get read like new ones.',
    broker: 'These sites usually list age, addresses and relatives.',
    mention: 'Comes up on the same search as your CV.',
  },
  safety: {
    breach: 'Leaked logins get tried on every other site.',
    photo: 'All a fake profile needs is a photo.',
    social: 'What a scammer reads first.',
    old_account: 'Old usernames link your accounts together.',
    broker: 'These sites usually list age, addresses and relatives.',
    mention: 'Details that make a scam call sound real.',
  },
  curious: {
    breach: 'Leaked logins get tried on every other site.',
    photo: 'Indexed, and open to anyone who looks.',
    social: 'Open to strangers, no login needed.',
    old_account: 'Still up, long after you stopped looking.',
    broker: 'These sites usually list age, addresses and relatives.',
    mention: 'One search away for anyone.',
  },
};

/**
 * The highest-stakes kinds that were found, ordered by why they came. Counts and site names only: nothing a sealed row hides.
 * `hiddenId`: the finding the teaser won't name (buildTeaser → hidden). It is counted, but its site is only part of "+N".
 */
export function stakeCards(found: Finding[], order: Kind[], concern: Concern | null, hiddenId?: string): Stake[] {
  const cards = order
    .map((kind) => {
      const items = found.filter((f) => kindOf(f) === kind);
      const total = new Set(items.map((f) => f.sourceDomain)).size;
      const sites = [...new Map(items.filter((f) => f.id !== hiddenId).map((f) => [f.sourceDomain, { name: f.sourceName, domain: f.sourceDomain }])).values()];
      return { kind, category: kind === 'breach' ? ('old_account' as const) : kind, count: items.length, title: s(items.length, ...TITLE[kind]), sites: sites.slice(0, 3), more: total - Math.min(3, sites.length), why: WHY[concern ?? 'curious'][kind] };
    })
    .filter((x) => x.count > 0);
  // Leaks and people-search records are the most serious kinds there are: when there are any, they always get a place.
  const serious = cards.filter((x) => x.kind === 'breach' || x.kind === 'broker');
  const rest = cards.filter((x) => !serious.includes(x)).slice(0, 3 - serious.length);
  return cards.filter((x) => serious.includes(x) || rest.includes(x));
}
