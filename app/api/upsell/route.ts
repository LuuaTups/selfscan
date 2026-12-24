import { NextResponse } from 'next/server';
import { getEntitlement, getFindings, loadScanApi } from '@/lib/scans';
import { createAddOn, type AddOn } from '@/lib/checkout';
import { track } from '@/lib/track';
import { allow } from '@/lib/ratelimit';
import { aiEnabled } from '@/lib/ai';
import { removable } from '@/lib/scoring';

// The old $19.99 "we file it for you" removal is no longer sold: only the deep read is bought here. (The DIY Removal Pack has its own
// route, /api/upsell/removal-pack.)
const isAddOn = (v: unknown): v is AddOn => v === 'deep_read';

// The one-time add-ons (AI deep read, data-broker removal), on the saved card. Only ever called by a tap on a button that shows the price. Nothing sold here renews or changes the plan.
export async function POST(req: Request) {
  const { scanId, kind } = await req.json().catch(() => ({}));
  if (!isAddOn(kind)) return NextResponse.json({ error: 'Unknown offer' }, { status: 400 });
  if (kind === 'deep_read' && !aiEnabled()) return NextResponse.json({ error: 'Not available' }, { status: 404 });
  const found = await loadScanApi(String(scanId ?? ''));
  if (!found?.user) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  // One tap = one charge: a double tap or a retry storm must not create a second off-session payment.
  if (!allow(`upsell:${found.user.id}:${kind}`, 1, 20_000)) return NextResponse.json({ error: 'Already processing' }, { status: 429 });
  const ent = await getEntitlement(found.scan, found.user);
  if (ent.level !== 'full' || (kind === 'deep_read' ? ent.deepRead : ent.removal)) return NextResponse.json({ error: 'Not eligible' }, { status: 409 });
  // Never take money for takedowns when there is no listing to take down.
  if (kind === 'removal' && !removable(await getFindings(found.scan)).length) return NextResponse.json({ error: 'There is no data-broker listing to remove in this report.' }, { status: 409 });
  try {
    const r = await createAddOn({ scan: found.scan, user: found.user, kind });
    await track('upsell_accept', { visitorId: found.visitorId, userId: found.user.id, scanId: found.scan.id }, { kind, status: r.status });
    return NextResponse.json(r);
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? 'Upsell failed' }, { status: 500 });
  }
}
