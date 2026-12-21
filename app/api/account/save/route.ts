import { NextResponse } from 'next/server';
import { q1 } from '@/lib/db';
import { getUser, getVisitorId } from '@/lib/session';
import { stripe } from '@/lib/stripe';
import { syncSubscription } from '@/lib/checkout';
import { track } from '@/lib/track';

// The one save offer shown when someone taps Cancel: pause 1 month, on the monthly Basic plan sold before. No plan or price changes here.
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  const { subscriptionId, action } = await req.json().catch(() => ({}));
  const row = await q1<{ sku: string; paused_at: string | null }>('select sku, paused_at from subscriptions where stripe_subscription_id = $1 and user_id = $2', [String(subscriptionId), user.id]);
  if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const s = stripe();
  const visitorId = await getVisitorId();

  if (action === 'pause' && row.sku === 'basic' && !row.paused_at) {
    // Once per subscription and the monthly plan only (a paused yearly invoice would be a free year).
    const sub = await s.subscriptions.retrieve(String(subscriptionId));
    if (sub.pause_collection || sub.status !== 'active') return NextResponse.json({ error: 'Not available' }, { status: 409 });
    const until = Math.floor(Date.now() / 1000) + 30 * 86400;
    const updated = await s.subscriptions.update(sub.id, { pause_collection: { behavior: 'void', resumes_at: until } });
    await syncSubscription(updated);
    await q1(`update subscriptions set paused_at = now() where stripe_subscription_id = $1`, [sub.id]);
  } else return NextResponse.json({ error: 'Not available' }, { status: 400 });

  await track('cancel_saved', { visitorId, userId: user.id }, { action });
  return NextResponse.json({ ok: true });
}
