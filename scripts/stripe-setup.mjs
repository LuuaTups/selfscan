// Checks that the one price the app sells exists in the Stripe account of STRIPE_SECRET_KEY.
// With a live key it only looks. With a test key it creates the same price once, because the app itself never does.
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
