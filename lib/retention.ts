import 'server-only';
import type Stripe from 'stripe';
import { q, q1 } from './db';
import { stripe } from './stripe';
import { syncSubscription } from './checkout';
import { MIN_CHARGE, PAUSE_MONTHS, PRICES, type Sku } from './config';

// What the cancel flow on the account page can offer instead of cancelling. Each works once per subscription, and is only
// shown when it can really be carried out: the page and api/account/save use the same two checks.

export type SubRow = {
  stripe_subscription_id: string;
  sku: Sku;
  status: string;
  cancel_at_period_end: boolean;
  cancel_at: string | null;
  paused_at: string | null;
  discounted_at: string | null;
};

const running = (s: SubRow) => s.status === 'active' && !s.cancel_at_period_end && !s.cancel_at;

export const canPause = (s: SubRow) => running(s) && !s.paused_at;

/**
 * Half price for 3 months only means something on a plan that bills monthly. On the yearly plan it would miss the renewal, or
 * bring it under Stripe's minimum charge, where the amount is added to the next invoice instead of being waived (MIN_CHARGE).
 */
export const canDiscount = (s: SubRow) => running(s) && !s.discounted_at && !s.sku.endsWith('_year') && Math.floor(PRICES[s.sku] / 2) >= MIN_CHARGE;

/** Calendar months later, clamped to the end of a shorter month like Stripe's billing dates. */
export function addMonths(from: Date, months: number): Date {
  const d = new Date(from);
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months);
  if (d.getUTCDate() !== day) d.setUTCDate(0);
  return d;
}

const load = (subscriptionId: string, userId: string) =>
  q1<SubRow>(
    'select stripe_subscription_id, sku, status, cancel_at_period_end, cancel_at, paused_at, discounted_at from subscriptions where stripe_subscription_id = $1 and user_id = $2',
    [subscriptionId, userId],
  );

type Result = 'ok' | 'not_found' | 'unavailable';

/**
 * Pauses for PAUSE_MONTHS: no re-scans, and the next charge moves that much later. Time already paid for is never lost.
 * trial_end moves the billing date itself. pause_collection would not do: it voids a yearly renewal that falls inside the pause
 * (a free year) and does nothing for one that doesn't.
 */
export async function pauseSubscription(subscriptionId: string, userId: string): Promise<Result> {
  const row = await load(subscriptionId, userId);
  if (!row) return 'not_found';
  if (!canPause(row)) return 'unavailable';
  // Claimed first: two taps must not move the date twice.
  const until = addMonths(new Date(), PAUSE_MONTHS);
  const claimed = await q1('update subscriptions set paused_at = now(), paused_until = $2 where stripe_subscription_id = $1 and paused_at is null returning 1 as ok', [subscriptionId, until.toISOString()]);
  if (!claimed) return 'unavailable';
  const release = () => q('update subscriptions set paused_at = null, paused_until = null where stripe_subscription_id = $1', [subscriptionId]);
  try {
    const s = stripe();
    const sub = await s.subscriptions.retrieve(subscriptionId);
    // An earlier try reached Stripe but its answer got lost: the date has already moved.
    if (!sub.metadata?.paused_until) {
      const end = sub.items.data[0]?.current_period_end;
      if (sub.status !== 'active' || sub.pause_collection || sub.cancel_at_period_end || sub.cancel_at || !end) {
        await release();
        return 'unavailable';
      }
      await s.subscriptions.update(sub.id, {
        trial_end: Math.floor(addMonths(new Date(end * 1000), PAUSE_MONTHS).getTime() / 1000),
        proration_behavior: 'none',
        metadata: { paused_until: until.toISOString() },
      });
    }
  } catch (e) {
    await release();
    throw e;
  }
  // Already paused at Stripe: a failed mirror is repaired by the webhook and must not undo the pause.
  await syncSubscription(subscriptionId).catch((e) => console.warn('[pause] sync', subscriptionId, String(e)));
  return 'ok';
}

const STAY_COUPON = 'STAY50';

/** 50% off the invoices of the next 3 months, on top of any discount the subscription already has. */
export async function discountSubscription(subscriptionId: string, userId: string): Promise<Result> {
  const row = await load(subscriptionId, userId);
  if (!row) return 'not_found';
  if (!canDiscount(row)) return 'unavailable';
  const claimed = await q1('update subscriptions set discounted_at = now() where stripe_subscription_id = $1 and discounted_at is null returning 1 as ok', [subscriptionId]);
  if (!claimed) return 'unavailable';
  try {
    const s = stripe();
    await s.coupons.retrieve(STAY_COUPON).catch((e: any) => {
      if (e?.code !== 'resource_missing') throw e;
      return s.coupons.create({ id: STAY_COUPON, percent_off: 50, duration: 'repeating', duration_in_months: 3, name: '50% off for 3 months' });
    });
    const sub: Stripe.Subscription = await s.subscriptions.retrieve(subscriptionId);
    const existing = (sub.discounts ?? []).map((d) => ({ discount: typeof d === 'string' ? d : d.id }));
    await s.subscriptions.update(sub.id, { discounts: [...existing, { coupon: STAY_COUPON }] });
  } catch (e) {
    await q('update subscriptions set discounted_at = null where stripe_subscription_id = $1', [subscriptionId]);
    throw e;
  }
  return 'ok';
}
