import type { Concern } from './config';
import type { Category } from './search/types';

/** Why someone came, read from the ad's ?intent= (nobody is asked). The labels are for the analytics page. The ids go into analytics metadata, so renaming one splits its history. */
export const INTENTS = [
  { id: 'check_myself', label: 'Check myself' },
  { id: 'before_date', label: 'Before a date' },
  { id: 'recruiter_check', label: 'Recruiter check' },
  { id: 'old_photos', label: 'Old photos & accounts' },
  { id: 'brokers', label: 'Data brokers' },
] as const;

export type Intent = (typeof INTENTS)[number]['id'];

export type IntentMatch = { param: string; intent: Intent; concern: Concern; headline: string; sub: string; /** the hero's button */ cta: string; /** the lines under the form (components/ScanScope.tsx), most relevant first */ scope: Scope[] };
export type Scope = 'photos' | 'accounts' | 'records';
export const DEFAULT_CTA = 'See what’s exposed';

/** The ad's ?intent= value: the hero repeats the ad's promise and the intent travels with the scan. */
const INTENT_PARAMS: IntentMatch[] = [
  {
    param: 'date',
    intent: 'before_date',
    concern: 'dating',
    headline: 'Your date will Google you. See what they find.',
    sub: 'Old photos, forgotten accounts, cached posts. Find out what is public on you before tonight.',
    cta: 'See what they’ll find',
    scope: ['photos', 'accounts', 'records'],
  },
  {
    param: 'recruiter',
    intent: 'recruiter_check',
    concern: 'job',
    headline: 'Recruiters Google you. See what they see.',
    sub: 'Old posts, dead profiles, cached pages. Get to them before the hiring manager does.',
    cta: 'See what they see',
    scope: ['accounts', 'records', 'photos'],
  },
  {
    param: 'scam',
    intent: 'check_myself',
    concern: 'safety',
    headline: 'Getting scam calls? See who has your data.',
    sub: 'People-search sites and data brokers publish profiles on millions of people. Check for yours.',
    cta: 'See who lists me',
    scope: ['records', 'accounts', 'photos'],
  },
  {
    param: 'self',
    intent: 'check_myself',
    concern: 'curious',
    headline: 'See what the internet still has on you.',
    sub: 'Forgotten posts, archived pages, cached photos, exposed records. Open to anyone who searches you.',
    cta: DEFAULT_CTA,
    scope: ['photos', 'accounts', 'records'],
  },
  {
    param: 'old',
    intent: 'old_photos',
    concern: 'curious',
    headline: 'Old photos. Dead accounts. See what’s still online.',
    sub: 'Deleting the app didn’t always delete the page. Find the photos, profiles and usernames you left behind.',
    cta: 'Find what’s left',
    scope: ['photos', 'accounts', 'records'],
  },
  {
    param: 'photos',
    intent: 'old_photos',
    concern: 'curious',
    headline: 'Has someone posted photos of you online?',
    sub: 'Shared albums, reposts, old profile pictures. See which photos come up around your email, before someone else does.',
    cta: 'Find my photos',
    scope: ['photos', 'accounts', 'records'],
  },
  {
    param: 'accounts',
    intent: 'old_photos',
    concern: 'curious',
    headline: 'How many old accounts are still open under your email?',
    sub: 'Every site you signed up for and forgot can still hold your data. Find the profiles and usernames you left behind.',
    cta: 'Find my old accounts',
    scope: ['accounts', 'photos', 'records'],
  },
  {
    param: 'leaks',
    intent: 'check_myself',
    concern: 'safety',
    headline: 'Are your old passwords sitting inside a data leak?',
    sub: 'We check your email against known data breaches and tell you which ones included passwords. We never ask for yours.',
    cta: 'Check for leaks',
    scope: ['accounts', 'records', 'photos'],
  },
  {
    param: 'chats',
    intent: 'old_photos',
    concern: 'curious',
    headline: 'Are your old chats and messages still public online?',
    sub: 'Forum posts, comments, public threads and pastes stay searchable for years. See which ones still lead to you.',
    cta: 'Find my old posts',
    scope: ['records', 'accounts', 'photos'],
  },
  {
    param: 'brokers',
    intent: 'brokers',
    concern: 'safety',
    headline: 'Data brokers are selling your address right now.',
    sub: 'People-search sites publish addresses, relatives and phone history on millions of people. See which ones could list you, and how to get out.',
    cta: 'See who lists me',
    scope: ['records', 'accounts', 'photos'],
  },
];
/** The intent ids work as ?intent= values too. */
const PARAM_ALIAS: Record<string, string> = { before_date: 'date', recruiter_check: 'recruiter', check_myself: 'self', old_photos: 'old' };

export function resolveIntentParam(raw?: string | null): IntentMatch | null {
  if (!raw) return null;
  return INTENT_PARAMS.find((m) => m.param === raw || PARAM_ALIAS[raw] === m.param) ?? null;
}

/** What the ad already says about why they came. Null = still worth asking during the scan. */
export function intentToConcern(intent?: string | null, intentParam?: string | null): Concern | null {
  if (intent === 'before_date') return 'dating';
  if (intent === 'recruiter_check') return 'job';
  if (intent === 'brokers') return 'safety';
  return intentParam === 'scam' || intentParam === 'brokers' ? 'safety' : null;
}

/** What the results put first: a category, or the breaches (which are filed under old accounts or mentions). */
export type Kind = Category | 'breach';

/**
 * The ads that promise one specific thing: the results answer that question first (app/s/[id]/results/summary.ts) and list
 * those findings first. The other ads are framed by their concern (lib/config.ts → CONCERNS).
 */
export type Focus = 'photos' | 'accounts' | 'leaks' | 'chats' | 'brokers';
/** `lead`: every finding of this kind comes before any other. Without it the rows take one of each kind in turn, starting in `order`. */
export const FOCUS: Record<Focus, { order: Kind[]; lead?: Kind; dossier: string; paywall: string }> = {
  photos: { order: ['photo', 'social', 'old_account', 'mention', 'breach', 'broker'], dossier: 'Where your photos and profiles turn up', paywall: 'See every photo and page we found' },
  accounts: { order: ['old_account', 'breach', 'social', 'mention', 'photo', 'broker'], dossier: 'Accounts that lead back to your email', paywall: 'See every account we traced' },
  leaks: { order: ['breach', 'broker', 'old_account', 'mention', 'social', 'photo'], dossier: 'Where your email is exposed', paywall: 'See every leak, and what to change first' },
  chats: { order: ['mention', 'old_account', 'social', 'breach', 'photo', 'broker'], dossier: 'Old threads and pages that match you', paywall: 'Open every thread and page we found' },
  brokers: { order: ['broker', 'breach', 'old_account', 'photo', 'mention', 'social'], lead: 'broker', dossier: 'Who lists you, and what else turns up', paywall: 'See all {n} results, and how to get taken down' },
};
export const focusOf = (intent?: string | null): Focus | null => (intent && Object.hasOwn(FOCUS, intent) ? (intent as Focus) : null);
