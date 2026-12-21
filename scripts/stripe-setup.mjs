// Checks that the one price the app sells, and the FIRST50 coupon of the first-year offer, exist in the Stripe account of STRIPE_SECRET_KEY.
// With a live key it only looks. With a test key it creates them once, because the app itself never does.
// Usage: npm run stripe:setup
import Stripe from 'stripe';

const key = process.env.STRIPE_SECRET_KEY;
if (!key) throw new Error('Set STRIPE_SECRET_KEY in .env.local');
const stripe = new Stripe(key);
const brand = process.env.NEXT_PUBLIC_BRAND_NAME || 'Mirror';

// Keep in sync with YEARLY in lib/config.ts
const YEARLY = { amount: 99, currency: 'usd', lookupKey: 'selfscan_basic_year_099_usd_v3' };

const p = (await stripe.prices.list({ lookup_keys: [YEARLY.lookupKey], active: true, limit: 1 })).data[0];
if (p) {
  const ok = p.unit_amount === YEARLY.amount && p.currency === YEARLY.currency && p.recurring?.interval === 'year' && p.recurring.interval_count === 1;
  console.log(ok ? 'ok     ' : 'WRONG  ', YEARLY.lookupKey, p.id, p.unit_amount, p.currency, p.recurring?.interval);
  if (!ok) process.exitCode = 1;
} else if (/^(sk|rk)_test_/.test(key)) {
  const created = await stripe.prices.create({
    currency: YEARLY.currency,
    unit_amount: YEARLY.amount,
    recurring: { interval: 'year' },
    lookup_key: YEARLY.lookupKey,
    product_data: { name: `${brand} · Full report` },
  });
  console.log('created', YEARLY.lookupKey, created.id, '(test mode)');
} else {
  console.error('missing', YEARLY.lookupKey, '(live mode: nothing was created)');
  process.exitCode = 1;
}

// The first-year offer. Keep in sync with FIRST50 and MIN_CHARGE in lib/config.ts.
// amount_off and not percent_off: the checkout needs an exact cent ($0.99 - $0.40 = $0.59).
const FIRST50 = { coupon: 'FIRST50', amount: 59 };
const MIN_CHARGE = 50;
const off = YEARLY.amount - FIRST50.amount;

const c = await stripe.coupons.retrieve(FIRST50.coupon).catch((e) => {
  if (e?.code === 'resource_missing') return null;
  throw e;
});
if (c) {
  const ok = c.valid && c.duration === 'once' && (c.amount_off != null ? c.amount_off === off && c.currency === YEARLY.currency : Math.round((YEARLY.amount * c.percent_off) / 100) === off);
  console.log(ok ? 'ok     ' : 'WRONG  ', FIRST50.coupon, c.amount_off ?? `${c.percent_off}%`, c.duration);
  if (!ok) process.exitCode = 1;
} else if (/^(sk|rk)_test_/.test(key)) {
  await stripe.coupons.create({ id: FIRST50.coupon, amount_off: off, currency: YEARLY.currency, duration: 'once', name: 'First year $0.59' });
  console.log('created', FIRST50.coupon, `${off} ${YEARLY.currency} off, once (test mode)`);
} else {
  // Optional: without it the app sells at the flat price and never shows the offer.
  console.log('missing', FIRST50.coupon, `(optional; live mode: nothing was created). Coupon id ${FIRST50.coupon}, ${off} ${YEARLY.currency} cents off, duration once`);
}
if (FIRST50.amount < MIN_CHARGE) {
  console.warn(`NOTE    ${FIRST50.coupon}: a first year of ${FIRST50.amount} cents is below Stripe's minimum charge of ${MIN_CHARGE}, so the app keeps the offer hidden. Raise FIRST50.amount in lib/config.ts and here.`);
}
