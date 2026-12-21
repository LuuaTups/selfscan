import { NextResponse } from 'next/server';
import { loadScanApi, getEntitlement } from '@/lib/scans';
import { createDeepRead } from '@/lib/checkout';
import { track } from '@/lib/track';
import { allow } from '@/lib/ratelimit';
import { aiEnabled } from '@/lib/ai';

// The one-time AI deep read, on the saved card. Nothing sold here renews or changes the plan.
export async function POST(req: Request) {
  const { scanId, kind } = await req.json().catch(() => ({}));
  if (kind !== 'deep_read') return NextResponse.json({ error: 'Unknown offer' }, { status: 400 });
  if (!aiEnabled()) return NextResponse.json({ error: 'Not available' }, { status: 404 });
  const found = await loadScanApi(String(scanId ?? ''));
  if (!found?.user) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  // One tap = one charge: a double tap or a retry storm must not create a second off-session payment.
  if (!allow(`upsell:${found.user.id}:${kind}`, 1, 20_000)) return NextResponse.json({ error: 'Already processing' }, { status: 429 });
  const ent = await getEntitlement(found.scan, found.user);
  if (ent.level !== 'full' || ent.deepRead) return NextResponse.json({ error: 'Not eligible' }, { status: 409 });
  try {
    const r = await createDeepRead({ scan: found.scan, user: found.user });
    await track('upsell_accept', { visitorId: found.visitorId, userId: found.user.id, scanId: found.scan.id }, { kind, status: r.status });
    return NextResponse.json(r);
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? 'Upsell failed' }, { status: 500 });
  }
}
