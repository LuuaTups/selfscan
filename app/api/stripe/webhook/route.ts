import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { stripe } from '@/lib/stripe';
import { q, q1 } from '@/lib/db';
import { cancelNow, settleByPaymentIntent, settlePurchase, subscriptionForPayment, syncSubscription } from '@/lib/checkout';
import { adminAlert } from '@/lib/alert';
import { rewardOnFirstRenewal } from '@/lib/referral';

// Backup path for granting purchases (the client also confirms directly) + subscription lifecycle + risk events.
// Events: payment_intent.succeeded, payment_intent.payment_failed, invoice.paid, invoice.upcoming,
// invoice.payment_failed, customer.subscription.updated, customer.subscription.deleted,
// charge.dispute.created, radar.early_fraud_warning.created, charge.refunded
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: 'Webhook secret not set' }, { status: 500 });
  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(body, req.headers.get('stripe-signature') ?? '', secret);
  } catch {
    return NextResponse.json({ error: 'Bad signature' }, { status: 400 });
  }

  // Errors → 500 so Stripe retries (every handler below is idempotent).
  try {
    await handle(event);
  } catch (e) {
    console.error('[webhook]', event.type, String(e));
    return NextResponse.json({ error: 'retry' }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}

const subIdOf = (inv: Stripe.Invoice) => {
  // `parent` on newer API versions, `subscription` on older ones (the webhook uses the account's default version).
  const ref = inv.parent?.subscription_details?.subscription ?? (inv as any).subscription;
  return typeof ref === 'string' ? ref : (ref?.id ?? null);
};
const piOf = (x: { payment_intent?: string | Stripe.PaymentIntent | null }) => (typeof x.payment_intent === 'string' ? x.payment_intent : (x.payment_intent?.id ?? null));

async function handle(event: Stripe.Event) {
  const s = stripe();
  switch (event.type) {
    case 'payment_intent.succeeded': {
      const purchaseId = event.data.object.metadata?.purchase_id;
      // No purchase_id (created elsewhere, or metadata lost): find the purchase by its PaymentIntent. Not ours → nothing to do.
      const r = purchaseId ? await settlePurchase(purchaseId) : await settleByPaymentIntent(event.data.object.id);
      if (!r) break;
      // Paid but someone else holds the settle lease (or it crashed): fail so Stripe retries after the lease expires.
      if (r.status === 'pending') throw new Error(`settle pending ${purchaseId}`);
      break;
    }

    case 'payment_intent.payment_failed': {
      // Card-testing guard: 3 declined attempts on one checkout → its subscription is cancelled, so the same
      // payment form can't be used to try more cards. (Renewals are left to Stripe's retries.)
      const { subscriptionId, billingReason } = await subscriptionForPayment(event.data.object.id).catch(() => ({ subscriptionId: null, billingReason: null }));
      if (!subscriptionId || billingReason !== 'subscription_create') break;
      const p = await q1<{ id: string; failures: number }>(
        `update purchases set failures = failures + 1 where stripe_subscription_id = $1 and status = 'pending' returning id, failures`,
        [subscriptionId],
      );
      if (p && p.failures >= 3) {
        const sub = await s.subscriptions.retrieve(subscriptionId);
        if (sub.status === 'incomplete') await s.subscriptions.cancel(subscriptionId); // errors → Stripe retries
        if (sub.status === 'incomplete' || sub.status === 'incomplete_expired' || sub.status === 'canceled') {
          await q(`update purchases set status = 'abandoned' where id = $1 and status = 'pending'`, [p.id]);
        }
      }
      break;
    }

    case 'invoice.paid': {
      const inv = event.data.object;
      const id = subIdOf(inv);
      if (id) {
        const p = await q1<{ id: string; status: string }>(`select id, status from purchases where stripe_subscription_id = $1 and status in ('pending','settling','abandoned')`, [id]);
        if (p?.status === 'abandoned') {
          // We gave up on this checkout, but its invoice got paid anyway (late confirmation / reused form). A payment that went
          // through stays: reopen the purchase and grant it like any other paid checkout (never cancelled or refunded here).
          await q(`update purchases set status = 'pending' where id = $1 and status = 'abandoned'`, [p.id]);
          void adminAlert('abandoned checkout paid', `Purchase ${p.id} (subscription ${id}) was paid after it had been given up on; it was granted. Check the subscription in Stripe is active.`).catch(() => {});
        }
        if (p) {
          const r = await settlePurchase(p.id);
          if (r.status === 'pending') throw new Error(`settle pending ${p.id}`); // Stripe retries once the lease is free
        } else if (await q1('select 1 from subscriptions where stripe_subscription_id = $1', [id])) await syncSubscription(id); // our renewal
        else break; // another business on the same Stripe account
        // The referrer's free month: when the friend's subscription renews for the first time.
        if (inv.billing_reason === 'subscription_cycle') {
          const renewals = await s.invoices.list({ subscription: id, limit: 3 });
          if (renewals.data.filter((i) => i.billing_reason === 'subscription_cycle' && i.status === 'paid').length === 1) {
            await rewardOnFirstRenewal(id).catch((e) => console.warn('[referral]', String(e))); // a missed reward must not block renewals
          }
        }
      }
      break;
    }

    // Acknowledged and nothing more: the app sends no billing emails. A failed renewal reaches us as customer.subscription.updated
    // (past_due), and the account page shows it.
    case 'invoice.upcoming':
    case 'invoice.payment_failed':
      break;

    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      await syncSubscription(event.data.object.id);
      break;

    case 'charge.dispute.created': {
      // A dispute: stop the subscription now, or the next renewal becomes a second dispute.
      const pi = piOf(event.data.object);
      if (!pi) break;
      await revoke(pi, 'disputed');
      break;
    }

    case 'radar.early_fraud_warning.created': {
      // The card issuer reported fraud: refund now (a refunded payment can't be disputed) and stop the subscription.
      const efw = event.data.object;
      const pi = piOf(efw);
      if (!pi || !(await ours(pi))) break; // the Stripe account is shared with another business — only touch our own payments
      if (efw.actionable) {
        try {
          await s.refunds.create({ payment_intent: pi, reason: 'fraudulent', metadata: { rule: 'early_fraud_warning' } }, { idempotencyKey: `efw:${efw.id}` });
        } catch (e: any) {
          // Already refunded or already disputed: nothing left to refund.
          if (!['charge_already_refunded', 'charge_disputed', 'refund_disputed_payment'].includes(e?.code)) throw e;
        }
      }
      await revoke(pi, 'refunded');
      break;
    }

    case 'charge.refunded': {
      // A full refund made outside the app (Stripe dashboard): close access too. Our own refunds carry a rule.
      const ch = event.data.object;
      const pi = piOf(ch);
      if (!pi || !ch.refunded) break;
      const refunds = await s.refunds.list({ charge: ch.id, limit: 10 });
      if (refunds.data.some((r) => r.metadata?.rule)) break;
      await revoke(pi, 'refunded');
      break;
    }
  }
}

/**
 * The subscription of ours behind a payment (first payment or a renewal), or null. The Stripe account is shared
 * with another business: anything that isn't in our own tables must never be touched.
 */
async function ours(paymentIntentId: string): Promise<{ subscriptionId: string | null } | null> {
  const p = await q1<{ stripe_subscription_id: string | null }>('select stripe_subscription_id from purchases where stripe_payment_intent_id = $1', [paymentIntentId]);
  if (p) return { subscriptionId: p.stripe_subscription_id };
  // Errors propagate (→ 500 → Stripe retries): a hiccup must not make one of our payments look like someone else's.
  const { subscriptionId } = await subscriptionForPayment(paymentIntentId);
  if (subscriptionId && (await q1('select 1 from subscriptions where stripe_subscription_id = $1', [subscriptionId]))) return { subscriptionId };
  return null;
}

/** Ends access for the purchase / subscription behind one of OUR payments. No-op for anything else. */
async function revoke(paymentIntentId: string, status: 'disputed' | 'refunded') {
  const own = await ours(paymentIntentId);
  if (!own) return;
  await q(
    `update purchases set status = $2, refunded_at = coalesce(refunded_at, now()) where stripe_payment_intent_id = $1 and status <> 'refunded_mismatch'`,
    [paymentIntentId, status],
  );
  if (own.subscriptionId) await cancelNow(own.subscriptionId); // errors → Stripe retries; billing must stop
}
