import { NextResponse } from 'next/server';
import { q1 } from '@/lib/db';
import { adContextFromRequest, hasAdConsent, sendAdEvent, type AdEvent } from '@/lib/adevents';
import { getVisitorId } from '@/lib/session';

const ALLOWED: AdEvent[] = ['ViewContent', 'InitiateCheckout', 'AddPaymentInfo', 'Lead'];

// Server mirror of browser pixel events (Purchase is sent from /api/checkout/confirm with the real amount).
export async function POST(req: Request) {
  if (!hasAdConsent(req)) return NextResponse.json({ ok: true, skipped: 'no consent' });
  const body = await req.json().catch(() => ({}));
  if (!ALLOWED.includes(body.name) || typeof body.eventId !== 'string') return NextResponse.json({ ok: false }, { status: 400 });
  const scan = body.scanId
    ? await q1<{ click_fb: string | null; click_tt: string | null; contact_email: string | null }>(
        'select click_fb, click_tt, contact_email from scans where id = $1 and visitor_id = $2',
        [String(body.scanId), await getVisitorId()],
      )
    : null;
  await sendAdEvent(
    body.name,
    body.eventId.slice(0, 80),
    adContextFromRequest(req, { fbclid: scan?.click_fb, ttclid: scan?.click_tt, email: scan?.contact_email, externalId: await getVisitorId() }),
    { value: Number.isFinite(body.value) ? body.value : undefined, currency: body.currency },
  );
  return NextResponse.json({ ok: true });
}
