import { NextResponse } from 'next/server';
import { q1 } from '@/lib/db';
import { getUser, getVisitorId } from '@/lib/session';
import { stripe } from '@/lib/stripe';
import { syncSubscription } from '@/lib/checkout';
import { track } from '@/lib/track';

// One-tap cancel. Access continues until the end of the paid period; no further charges.
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  const { subscriptionId } = await req.json().catch(() => ({}));
  const row = await q1('select 1 from subscriptions where stripe_subscription_id = $1 and user_id = $2', [String(subscriptionId), user.id]);
  if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const cur = await stripe().subscriptions.retrieve(String(subscriptionId));
  // Behind on payment: end it now, so Stripe's retries can't charge after they cancelled.
  if (cur.status === 'past_due' || cur.status === 'unpaid' || cur.status === 'incomplete') await stripe().subscriptions.cancel(cur.id);
  else await stripe().subscriptions.update(cur.id, { cancel_at_period_end: true });
  await syncSubscription(cur.id);
  await track('subscription_cancel', { visitorId: await getVisitorId(), userId: user.id }, { subscriptionId });
  return NextResponse.json({ ok: true });
}
