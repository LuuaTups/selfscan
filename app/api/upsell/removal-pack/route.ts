import { NextResponse } from 'next/server';
import { getEntitlement, loadScanApi } from '@/lib/scans';
import { createRemovalPackPayment } from '@/lib/checkout';
import { track } from '@/lib/track';
import { allow } from '@/lib/ratelimit';

// Starts the one-time $9.99 DIY Removal Pack payment: a PaymentIntent that is NOT confirmed here. The browser confirms it only
// after an explicit tap (the saved card, or the Payment Element). Idempotent: already bought → { alreadyOwned: true }.
export async function POST(req: Request) {
  const { scanId } = await req.json().catch(() => ({}));
  const found = await loadScanApi(String(scanId ?? ''));
  if (!found?.user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  if (!allow(`removal_pack:${found.user.id}`, 10, 60_000)) return NextResponse.json({ error: 'Too many attempts. Try again in a minute.' }, { status: 429 });
  const ent = await getEntitlement(found.scan, found.user);
  if (ent.level === 'score') return NextResponse.json({ error: 'Unlock the report first' }, { status: 409 });
  if (ent.removalPack) return NextResponse.json({ alreadyOwned: true });
  try {
    const r = await createRemovalPackPayment({ scan: found.scan, user: found.user });
    if (!r.alreadyOwned) await track('upsell_checkout_start', { visitorId: found.visitorId, userId: found.user.id, scanId: found.scan.id }, { kind: 'removal_pack', savedCard: !!r.savedCard });
    return NextResponse.json(r);
  } catch (e: any) {
    console.error('[removal-pack]', String(e));
    return NextResponse.json({ error: e?.message ?? 'Could not start the payment' }, { status: 500 });
  }
}
