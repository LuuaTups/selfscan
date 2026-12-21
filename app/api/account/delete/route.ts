import { NextResponse } from 'next/server';
import { q } from '@/lib/db';
import { clearSession, getUser, getVisitorId } from '@/lib/session';
import { stripe } from '@/lib/stripe';

// GDPR erasure: cancels subscriptions immediately and deletes every scan, finding and account row.
// (Stripe keeps its own payment records as required for accounting.)
export async function POST() {
  const [user, visitorId] = await Promise.all([getUser(), getVisitorId()]);
  // Behaviour events carry a browser id of their own, so they are found through the scans they mention. Runs before the scans go.
  const forgetBehaviour = () =>
    q(
      `delete from analytics_events where visitor_id in (
         select a.visitor_id from analytics_events a join scans s on s.id = a.metadata_json->>'scanId'
         where s.visitor_id = $1 or s.user_id = $2)`,
      [visitorId, user?.id ?? null],
    );
  if (user) {
    const subs = await q<{ stripe_subscription_id: string }>(
      `select stripe_subscription_id from subscriptions where user_id = $1 and status not in ('canceled','incomplete_expired')`,
      [user.id],
    );
    // Stop billing first — every live subscription of this customer in Stripe (also ones not granted yet).
    // If Stripe can't be reached, keep the account so they can try again (never "deleted but still billed").
    const fail = () => NextResponse.json({ error: "We couldn't cancel your subscription just now — try again in a minute." }, { status: 503 });
    const ids = new Set(subs.map((x) => x.stripe_subscription_id));
    if (user.stripe_customer_id) {
      const list = await stripe().subscriptions.list({ customer: user.stripe_customer_id, status: 'all', limit: 100 }).catch(() => null);
      if (!list) return fail();
      for (const x of list.data) ids.add(x.id);
    }
    for (const id of ids) {
      const cur = await stripe().subscriptions.retrieve(id).catch(() => null);
      if (!cur) return fail();
      if (cur.status !== 'canceled' && cur.status !== 'incomplete_expired') {
        const ok = await stripe().subscriptions.cancel(cur.id).then(() => true, () => false);
        if (!ok) return fail();
      }
    }
    await forgetBehaviour();
    await q('delete from scans where user_id = $1', [user.id]);
    await q('delete from events where user_id = $1', [user.id]);
    await q('delete from users where id = $1', [user.id]);
    await clearSession();
  }
  if (!user) await forgetBehaviour();
  await q('delete from scans where visitor_id = $1', [visitorId]);
  await q('delete from events where visitor_id = $1', [visitorId]);
  return NextResponse.json({ ok: true });
}
