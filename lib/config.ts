// Central product config. Everything a growth person might want to tweak lives here.

export const BRAND = process.env.NEXT_PUBLIC_BRAND_NAME || 'Mirror';
export const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || 'support@example.com';
/** Operator shown in the footer, terms and emails (Stripe, TikTok and EU law want it on the site). */
export const COMPANY = {
  name: process.env.NEXT_PUBLIC_COMPANY_NAME || 'OÜ Drealm',
  regCode: process.env.NEXT_PUBLIC_COMPANY_REG_CODE || '',
  /** Full registered address: terms + privacy pages (EU law wants the trader's geographic address). */
  address: process.env.NEXT_PUBLIC_COMPANY_ADDRESS || 'Estonia',
  /** Short location for the footer on every page. */
  location: process.env.NEXT_PUBLIC_COMPANY_LOCATION || 'Estonia',
};
export const APP_URL = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');

export const IS_PROD = process.env.NODE_ENV === 'production';

// Lowercase ISO code. Stripe charges in this currency.
export const CURRENCY = (process.env.CURRENCY || 'usd').toLowerCase();
export const CURRENCY_SYMBOL: Record<string, string> = { usd: '$', eur: '€', aud: 'A$', gbp: '£' };

/** Thresholds below which a real-data element is hidden instead of faked. */
export const THRESHOLDS = {
  scansTodayMin: 500, // hero "N scans today"
  percentileSampleMin: 200, // "More visible than X% of people" needs this many completed scans
  fullDossierMin: 4, // fewer results than this: the results page offers the deep scan instead of "reveal all"
  refundBelowFindings: 5, // legacy: the automatic "fewer than 5 findings" refund is switched off (lib/checkout.ts → grant); not shown anywhere
  unlocksWeekMin: 50, // paywall "N people unlocked their report this week" (real count, shown from 50)
};

export const DATA_RETENTION_DAYS = 30;

/** How long the cancel flow's pause lasts (lib/retention.ts). */
export const PAUSE_MONTHS = 3;

/** Legacy: the self-serve refund window. Switched off (app/api/account/refund returns 410) and no longer promised anywhere. */
export const REFUND_DAYS = 7;

/** The full report without daily alerts: today's yearly plan, or the monthly one sold before. */
export const isBasic = (sku: string | null | undefined) => sku === 'basic' || sku === 'basic_year';
export const isPlus = (sku: string | null | undefined) => sku === 'plus' || sku === 'plus_year';

// ---- Hero headlines, swapped by ?hook= to match the ad ----
export const HOOKS: Record<string, { headline: string; sub?: string }> = {
  default: { headline: 'Type your email. See what the internet says about you.' },
  // one key per ad angle — use ?hook=<key> in the ad link so the page repeats the ad's promise
  recruiters: { headline: 'Recruiters Google you. See what they see.' },
  dates: { headline: 'Your date will Google you. See what they find.' },
  brokers: { headline: 'People-search sites list millions of home addresses. See if yours is one.' },
  stranger: { headline: 'What does a stranger learn about you in 30 seconds?' },
  score: { headline: "What's your internet exposure score? Find out in 30 seconds." },
  past: { headline: 'Your old accounts are still online. See which ones.' },
  forgot: { headline: 'The internet never forgets. See what it remembers about you.' },
  privacy: { headline: 'You think you are private online. Check in 30 seconds.' },
  first: { headline: "They'll look you up. See it first." },
  clients: { headline: 'Your clients look you up. Here’s what they find.' },
  stranger2: { headline: 'Find out how a stranger sees you online.' },
  challenge: { headline: "What's your Exposure Score? 0 = invisible, 100 = fully exposed." },
  street: { headline: 'Type your email. Watch the internet answer.' },
};

/**
 * Why they came, known from the ad's hook or intent. Nobody is asked.
 * It decides who the results are framed for: the audience in the headline, which findings come first,
 * and the paywall title. Personalisation only re-orders and re-labels real findings.
 */
export type Concern = 'job' | 'dating' | 'safety' | 'curious';
export const CONCERNS: Record<Concern, { who: string; headline: (first: string) => string; /** title of the sealed list */ dossier: string; paywall: string; order: ('social' | 'mention' | 'photo' | 'old_account' | 'broker')[] }> = {
  job: {
    who: 'a recruiter',
    headline: (f) => `${f}, this is what a recruiter finds.`,
    dossier: 'What a recruiter could read before the interview',
    paywall: 'See all {n} results a recruiter can find',
    order: ['old_account', 'photo', 'mention', 'social', 'broker'],
  },
  dating: {
    who: 'a date',
    headline: (f) => `${f}, this is what your date finds.`,
    dossier: 'What a date could read before you meet',
    paywall: 'See all {n} results your date can find',
    order: ['photo', 'old_account', 'social', 'mention', 'broker'],
  },
  safety: {
    who: 'a stranger',
    headline: (f) => `${f}, this is what a stranger can find.`,
    dossier: 'What anyone could look up about you',
    paywall: 'See all {n} results — and who lists your details',
    order: ['broker', 'old_account', 'photo', 'mention', 'social'],
  },
  curious: {
    who: 'a stranger',
    headline: (f) => `${f}, here's what the internet says about you.`,
    dossier: 'What the internet brings up about you',
    paywall: 'Unlock all {n} findings about you',
    order: ['broker', 'old_account', 'photo', 'mention', 'social'],
  },
};
export const isConcern = (v: unknown): v is Concern => typeof v === 'string' && v in CONCERNS;
/** Ad angles that already tell us why they came. */
export const HOOK_CONCERN: Record<string, Concern> = { recruiters: 'job', clients: 'job', dates: 'dating', brokers: 'safety', privacy: 'safety' };

export const PAYWALL_HEADLINES = {
  A: 'Unlock all {n} findings about you',
  B: 'See everything a stranger can find',
  C: "You've seen the score. Now see the receipts.",
  /** {records}: the compiled record count of this scan (lib/view.ts → buildTeaser), the same number as above the lock. */
  D: 'Your report is ready. {records} records on you.',
} as const;

// ---- Pricing (smallest currency unit) ----
// One plan is sold: the full report at a flat yearly price. The only discount is FIRST50 on the first year; it never goes up later.
// basic_year = that plan · basic, plus, plus_year = no longer sold, kept for the people who still have them
// deep_read, removal = one-time add-ons, bought after the report opens. removal was a subscription before: PRICES.removal is that old price.
// removal_pack = the one-time DIY Removal Pack (lib/removal-pack.ts): checklist, letters and PDF. Nothing is filed for the buyer.
export type Sku = 'basic_year' | 'basic' | 'plus' | 'plus_year' | 'deep_read' | 'removal' | 'removal_pack';
export type Plan = 'basic_year' | 'basic' | 'plus' | 'plus_year';

/**
 * The live Stripe price every new subscription uses. Found by its lookup key, then by its id; never created by the app
 * (lib/stripe.ts → yearlyPriceId). A different price means a new Stripe price and new values here.
 */
export const YEARLY = {
  amount: 99,
  currency: 'usd',
  lookupKey: 'selfscan_basic_year_099_usd_v3',
  priceId: 'price_1UoxUpB5Ab6YCpleo7AjHi2v',
} as const;

/**
 * The first-year downsell (Paywall.tsx): this price for year one through a "once" Stripe coupon, then the flat YEARLY price.
 * Every place that shows it reads `amount`; the coupon has to take exactly YEARLY.amount - amount off.
 */
export const FIRST50 = { coupon: 'FIRST50', amount: 59 } as const;

/**
 * Stripe's smallest card charge in USD. Below it Stripe collects nothing: it marks the invoice paid and adds the amount to the next one.
 * An offer under this line is therefore never shown (lib/stripe.ts → first50Available). An account that pays out in another currency
 * needs that currency's minimum after conversion too (EUR: €0.50).
 */
export const MIN_CHARGE: number = 50;

/** Legacy: the one-time "we file it for you" removal. No longer offered; kept for the purchases that already have it. */
export const REMOVAL_ONCE = 1999;

/**
 * The DIY Removal Pack: one-time, no subscription. The live Stripe product prod_VrlaTnVMHsVzu0 ("Mirror Removal Pack") and its
 * one-time price. The PaymentIntent is created for exactly `amount` in `currency` (lib/checkout.ts → createRemovalPackPayment).
 */
export const REMOVAL_PACK = {
  sku: 'removal_pack',
  amount: 999,
  currency: 'usd',
  productId: 'prod_VrlaTnVMHsVzu0',
  priceId: 'price_1Uq23MB5Ab6YCple4E1LYCpe',
  lookupKey: 'selfscan_removal_pack_999_usd_v1',
} as const;

/** List prices. Only basic_year and deep_read can be bought at these; the rest feed the admin revenue estimate. */
export const PRICES: Record<Sku, number> = { basic_year: YEARLY.amount, deep_read: 199, basic: 499, plus: 699, plus_year: 2999, removal: 499, removal_pack: REMOVAL_PACK.amount };

export const SKU_META: Record<Sku, { name: string }> = {
  basic_year: { name: 'Full report' },
  basic: { name: 'Full report' },
  plus: { name: 'Full report + auto-monitoring' },
  plus_year: { name: 'Full report + auto-monitoring (yearly)' },
  deep_read: { name: 'AI deep read' },
  removal: { name: 'Data-broker removal' },
  removal_pack: { name: 'Removal pack' },
};

export function money(amount: number, currency = CURRENCY) {
  const sym = CURRENCY_SYMBOL[currency] ?? currency.toUpperCase() + ' ';
  const v = amount / 100;
  return `${sym}${Number.isInteger(v) ? v.toString() : v.toFixed(2)}`;
}

/** "$0.0027": the yearly price over 365 days, for the line under it. */
export const DAILY_PRICE = `${CURRENCY_SYMBOL[YEARLY.currency]}${(YEARLY.amount / 100 / 365).toFixed(4)}`;

/** "$0.99/year" */
export const YEARLY_PRICE = `${money(YEARLY.amount, YEARLY.currency)}/year`;
