import 'server-only';
import Stripe from 'stripe';
import { BRAND, CURRENCY, YEARLY } from './config';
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
