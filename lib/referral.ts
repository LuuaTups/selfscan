import 'server-only';
import { q, q1 } from './db';
import { stripe } from './stripe';

// Referral reward for people still on a monthly plan sold before: a free month
// once the friend has really stayed — on the friend's first renewal (not at signup, which a self-referral
// from a second browser or a quick refund could farm).

/** Referrer user id if this scan came from a real referral link (and isn't the referrer themselves). */
export async function referrerFor(scan: { ref: string | null; user_id: string | null; visitor_id: string }) {
  if (!scan.ref) return null;
  const r = await q1<{ id: string }>('select id from users where referral_code = $1', [scan.ref]);
  if (!r || r.id === scan.user_id) return null;
  return r.id;
}

const FREE_MONTH_COUPON = 'selfscan_referral_free_month_v1';
const MAX_REWARDS = 12; // free months per referrer, ever

/** Called on a subscription's first renewal (invoice.paid, billing_reason = subscription_cycle). */
export async function rewardOnFirstRenewal(subscriptionId: string) {
  const friend = await q1<{ id: string; scan_id: string; user_id: string; ref: string | null; visitor_id: string; scan_user: string | null }>(
    `select p.id, p.scan_id, p.user_id, s.ref, s.visitor_id, s.user_id as scan_user from purchases p join scans s on s.id = p.scan_id
      where p.stripe_subscription_id = $1 and p.kind = 'checkout' and p.status = 'paid' and p.refunded_at is null`,
    [subscriptionId],
  );
  if (!friend?.ref) return;
  const referrerId = await referrerFor({ ref: friend.ref, user_id: friend.user_id, visitor_id: friend.visitor_id });
  if (!referrerId || referrerId === friend.user_id) return;

  const s = stripe();
  const [friendUser, refUser] = await Promise.all([
    q1<{ stripe_customer_id: string | null }>('select stripe_customer_id from users where id = $1', [friend.user_id]),
    q1<{ stripe_customer_id: string | null }>('select stripe_customer_id from users where id = $1', [referrerId]),
  ]);
  // Same card on both sides = the same person.
  const fingerprint = async (customer: string | null | undefined) => {
    if (!customer) return null;
    const c = (await s.customers.retrieve(customer).catch(() => null)) as any;
    const pm = c?.invoice_settings?.default_payment_method;
    if (!pm) return null;
    const m = await s.paymentMethods.retrieve(typeof pm === 'string' ? pm : pm.id).catch(() => null);
    return m?.card?.fingerprint ?? null;
  };
  const [a, b] = await Promise.all([fingerprint(friendUser?.stripe_customer_id), fingerprint(refUser?.stripe_customer_id)]);
  if (a && b && a === b) return;

  const given = await q1<{ n: string }>(`select count(*)::text as n from unlocks where kind like $1`, [`ref_reward:${referrerId}:%`]);
  if (Number(given?.n ?? 0) >= MAX_REWARDS) return;
  const key = `ref_reward:${referrerId}:${friend.id}`;
  if (await q1('select 1 from unlocks where kind = $1', [key])) return; // already rewarded

  // A free MONTH: only on a monthly plan (never on the yearly price: 100% off its invoice would be a free year).
  const sub = await q1<{ stripe_subscription_id: string }>(
    `select stripe_subscription_id from subscriptions where user_id = $1 and status in ('active','trialing') and sku in ('basic','plus') order by created_at desc limit 1`,
    [referrerId],
  );
  if (!sub) return; // referrer has no monthly subscription to discount
  try {
    await s.coupons.retrieve(FREE_MONTH_COUPON);
  } catch {
    await s.coupons.create({ id: FREE_MONTH_COUPON, percent_off: 100, duration: 'once', name: 'Free month (friend joined)' });
  }
  const cur = await s.subscriptions.retrieve(sub.stripe_subscription_id);
  const existing = (cur.discounts ?? []).map((d) => ({ discount: typeof d === 'string' ? d : d.id }));
  await s.subscriptions.update(cur.id, { discounts: [...existing, { coupon: FREE_MONTH_COUPON }] });
  await q(`insert into unlocks (scan_id, kind, reason) values ($1, $2, 'referral') on conflict do nothing`, [friend.scan_id, key]);
}
