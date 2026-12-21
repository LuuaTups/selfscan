import { NextResponse } from 'next/server';
import { q1 } from '@/lib/db';
import { settlePurchase } from '@/lib/checkout';
import { getUser, getVisitorId } from '@/lib/session';
import { track } from '@/lib/track';
import { adContextFromRequest, hasAdConsent, sendAdEvent } from '@/lib/adevents';

export async function POST(req: Request) {
  const { purchaseId } = await req.json().catch(() => ({}));
  const user = await getUser();
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  const p = await q1<{ id: string; scan_id: string; items: unknown; amount: number; currency: string; kind: string }>(
    'select id, scan_id, items, amount, currency, kind from purchases where id = $1 and user_id = $2',
    [String(purchaseId), user.id],
  );
  if (!p) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const r = await settlePurchase(p.id);
  if (r.status === 'paid') {
    await track('purchase', { visitorId: await getVisitorId(), userId: user.id, scanId: p.scan_id }, { items: p.items, amount: p.amount, refunded: !!r.refunded });
    if (hasAdConsent(req) && !r.refunded) {
      const scan = await q1<{ click_fb: string | null; click_tt: string | null }>('select click_fb, click_tt from scans where id = $1', [p.scan_id]);
      const fresh = await q1<{ email: string | null }>('select email from users where id = $1', [user.id]);
      await sendAdEvent(
        'Purchase',
        p.id, // same id as the browser pixel → counted once
        adContextFromRequest(req, { fbclid: scan?.click_fb, ttclid: scan?.click_tt, email: fresh?.email, externalId: user.id }),
        { value: p.amount, currency: p.currency },
      ).catch(() => {});
    }
  }
  return NextResponse.json(r);
}
