import { NextResponse } from 'next/server';
import { q, q1 } from '@/lib/db';
import { getUser, getVisitorId } from '@/lib/session';
import { stripe } from '@/lib/stripe';
import { cancelNow } from '@/lib/checkout';
import { REFUND_DAYS } from '@/lib/config';
import { track } from '@/lib/track';

// Money-back guarantee: everything paid for this report (plan + add-ons) back in one tap, within REFUND_DAYS
// of the first payment. Cheaper than a chargeback (no dispute fee, no hit on the dispute ratio).
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  const { purchaseId } = await req.json().catch(() => ({}));
  const first = await q1<{ id: string; scan_id: string | null }>(
    `select id, scan_id from purchases
      where id = $1 and user_id = $2 and kind = 'checkout' and status = 'paid' and refunded_at is null
        and created_at > now() - ($3 || ' days')::interval`,
    [String(purchaseId), user.id, String(REFUND_DAYS)],
  );
  if (!first) return NextResponse.json({ error: 'This payment can no longer be refunded here — email support.' }, { status: 409 });
  const all = await q<{ id: string; stripe_payment_intent_id: string | null; stripe_subscription_id: string | null }>(
    `select id, stripe_payment_intent_id, stripe_subscription_id from purchases
      where user_id = $1 and scan_id is not distinct from $2 and status = 'paid' and refunded_at is null`,
    [user.id, first.scan_id],
  );
  const s = stripe();
  // 1) stop every subscription, 2) refund every payment, 3) only then mark them refunded. Errors propagate.
  for (const p of all) if (p.stripe_subscription_id) await cancelNow(p.stripe_subscription_id);
  for (const p of all) {
    let pi = p.stripe_payment_intent_id;
    if (!pi && p.stripe_subscription_id) {
      const sub = await s.subscriptions.retrieve(p.stripe_subscription_id);
      const inv = typeof sub.latest_invoice === 'string' ? sub.latest_invoice : sub.latest_invoice?.id;
      if (inv) {
        const pays = await s.invoicePayments.list({ invoice: inv, limit: 1 });
        const ref = pays.data[0]?.payment?.payment_intent;
        pi = typeof ref === 'string' ? ref : (ref?.id ?? null);
      }
    }
    if (!pi) return NextResponse.json({ error: "We couldn't find this payment — email support and we'll refund it by hand." }, { status: 500 });
    try {
      await s.refunds.create({ payment_intent: pi, reason: 'requested_by_customer', metadata: { purchase_id: p.id, rule: 'money_back_guarantee' } }, { idempotencyKey: `refund:${p.id}` });
    } catch (e: any) {
      if (e?.code !== 'charge_already_refunded') throw e;
    }
    p.stripe_payment_intent_id = pi;
  }
  // Only after every refund went through (a retry redoes the idempotent refunds above).
  for (const p of all) {
    await q(`update purchases set status = 'refunded', refunded_at = now(), stripe_payment_intent_id = coalesce(stripe_payment_intent_id, $2) where id = $1`, [p.id, p.stripe_payment_intent_id]);
  }
  await track('refund_self', { visitorId: await getVisitorId(), userId: user.id, scanId: first.scan_id }, { purchases: all.length });
  return NextResponse.json({ ok: true });
}
