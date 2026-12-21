import 'server-only';
import Stripe from 'stripe';
import { BRAND, CURRENCY, FIRST50, MIN_CHARGE, YEARLY } from './config';
import { q } from './db';
import type { User } from './session';

let _stripe: Stripe | null = null;
export function stripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('STRIPE_SECRET_KEY is not set — copy .env.example to .env.local and add your test key.');
  if (!_stripe) _stripe = new Stripe(key, { appInfo: { name: BRAND } });
  return _stripe;
}

export function stripeConfigured() {
  return !!process.env.STRIPE_SECRET_KEY && !!process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
}

/** Exactly the price on screen: right amount, right currency, billed once a year, on sale. */
const isYearlyPrice = (p: Stripe.Price) =>
  p.active && p.unit_amount === YEARLY.amount && p.currency === YEARLY.currency && p.recurring?.interval === 'year' && p.recurring.interval_count === 1;

let yearlyPrice: string | null = null;

/**
 * The Stripe Price every new subscription uses: by lookup key, then by id. It is never created here. If neither is the
 * price we show, this throws and nobody is charged.
 */
export async function yearlyPriceId(): Promise<string> {
  if (yearlyPrice) return yearlyPrice;
  if (CURRENCY !== YEARLY.currency) throw new Error(`CURRENCY is ${CURRENCY}, but the yearly price is in ${YEARLY.currency}`);
  const s = stripe();
  const byKey = (await s.prices.list({ lookup_keys: [YEARLY.lookupKey], active: true, limit: 1 })).data[0];
  if (byKey && isYearlyPrice(byKey)) return (yearlyPrice = byKey.id);
  const byId = await s.prices.retrieve(YEARLY.priceId);
  if (!isYearlyPrice(byId)) throw new Error(`Stripe price ${YEARLY.priceId} is not the ${YEARLY.amount} ${YEARLY.currency}/year price`);
  return (yearlyPrice = byId.id);
}

let first50: { ok: boolean; at: number } | null = null;
const FIRST50_RECHECK_MS = 5 * 60_000;

/** The offer turned out not to work at the checkout: stop showing it until the next check. */
export const first50Failed = () => {
  first50 = { ok: false, at: Date.now() };
};

/**
 * Whether the first-year price can really be charged: Stripe can collect that amount, and the coupon exists, is valid, lasts
 * one invoice and takes the right amount off. Anything else means the offer is not shown and the flat price stays. Never throws.
 */
export async function first50Available(): Promise<boolean> {
  if (first50 && Date.now() - first50.at < FIRST50_RECHECK_MS) return first50.ok;
  let why: string | null = null;
  if (FIRST50.amount < MIN_CHARGE) why = `${FIRST50.amount} is below Stripe's minimum charge of ${MIN_CHARGE}`;
  else {
    try {
      const c = await stripe().coupons.retrieve(FIRST50.coupon);
      const off = c.amount_off != null ? (c.currency === YEARLY.currency ? c.amount_off : 0) : Math.round((YEARLY.amount * (c.percent_off ?? 0)) / 100);
      if (!c.valid || c.duration !== 'once' || off !== YEARLY.amount - FIRST50.amount) why = 'the coupon is expired, not "once", or a different amount';
    } catch (e) {
      why = String(e);
    }
  }
  if (why) console.warn(`[${FIRST50.coupon}] offer is off: ${why}`);
  first50 = { ok: !why, at: Date.now() };
  return !why;
}

/** `email` is the one given at checkout; the account's own (from an earlier payment) wins. */
export async function ensureCustomer(user: User, email?: string | null): Promise<string> {
  if (user.stripe_customer_id) {
    // Made during an earlier attempt, before they gave or corrected their email.
    if (email && !user.email) await stripe().customers.update(user.stripe_customer_id, { email }).catch(() => {});
    return user.stripe_customer_id;
  }
  const c = await stripe().customers.create({
    email: user.email ?? email ?? undefined,
    name: user.name ?? undefined,
    metadata: { user_id: user.id },
  });
  await q('update users set stripe_customer_id = $2 where id = $1', [user.id, c.id]);
  user.stripe_customer_id = c.id;
  return c.id;
}

/** What buyers see on their bank statement — a recognisable name prevents "I don't know this charge" disputes. */
export function statementDescriptor() {
  return (process.env.STATEMENT_DESCRIPTOR || `${BRAND} REPORT`).toUpperCase().replace(/[^A-Z0-9 .-]/g, '').slice(0, 22);
}
