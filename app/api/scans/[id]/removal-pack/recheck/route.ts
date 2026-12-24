import { NextResponse } from 'next/server';
import { getEntitlement, loadScanApi } from '@/lib/scans';
import { createScan } from '@/lib/createscan';
import { clientIp } from '@/lib/ratelimit';
import { isEmail } from '@/lib/target';
import { track } from '@/lib/track';

// "Re-run scan to check what's gone": a fresh scan of the same email (or name and city), for a Removal Pack buyer.
// The same createScan as the homepage, with its limits.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const found = await loadScanApi(id);
  if (!found?.user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  const ent = await getEntitlement(found.scan, found.user);
  if (!ent.removalPack) return NextResponse.json({ error: 'Removal Pack not purchased' }, { status: 403 });
  const { scan } = found;
  const body = isEmail(scan.name) ? { email: scan.name } : { name: scan.name, city: scan.city ?? undefined };
  const r = await createScan({ ...body, hook: scan.hook ?? undefined }, clientIp(req));
  if (!('id' in r)) return NextResponse.json({ error: r.error }, { status: r.status });
  await track('removal_pack_recheck', { visitorId: found.visitorId, userId: found.user.id, scanId: id }, { newScanId: r.id });
  return NextResponse.json({ id: r.id });
}
