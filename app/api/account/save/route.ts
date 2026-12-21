import { NextResponse } from 'next/server';
import { getUser, getVisitorId } from '@/lib/session';
import { discountSubscription, pauseSubscription } from '@/lib/retention';
import { track } from '@/lib/track';

// The offers of the cancel flow on the account page: pause for 3 months, or half price for 3 months on a monthly plan.
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  const { subscriptionId, action } = await req.json().catch(() => ({}));
  const run = action === 'pause' ? pauseSubscription : action === 'discount' ? discountSubscription : null;
  if (!run) return NextResponse.json({ error: 'Not available' }, { status: 400 });
  try {
    const r = await run(String(subscriptionId), user.id);
    if (r === 'not_found') return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (r === 'unavailable') return NextResponse.json({ error: 'This isn’t available for your plan any more. Nothing was changed.' }, { status: 409 });
  } catch (e) {
    console.error('[save]', action, String(e));
    return NextResponse.json({ error: 'That didn’t work just now. Nothing was changed, please try again.' }, { status: 502 });
  }
  await track('cancel_saved', { visitorId: await getVisitorId(), userId: user.id }, { action });
  return NextResponse.json({ ok: true });
}
