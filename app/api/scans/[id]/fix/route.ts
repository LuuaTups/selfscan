import { NextResponse } from 'next/server';
import { q } from '@/lib/db';
import { getEntitlement, loadScanApi } from '@/lib/scans';
import { track } from '@/lib/track';

// "Mark as done" on a fix-plan item in the paid report.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const found = await loadScanApi(id);
  if (!found?.user) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const ent = await getEntitlement(found.scan, found.user);
  if (ent.level !== 'full') return NextResponse.json({ error: 'Report locked' }, { status: 403 });
  const { findingId, done } = await req.json().catch(() => ({}));
  const rows = await q<{ id: string }>(
    `update findings set fixed_at = ${done ? 'now()' : 'null'} where id = $1 and scan_id = $2 returning id`,
    [String(findingId ?? ''), id],
  );
  if (!rows.length) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  await track('fix_marked', { visitorId: found.visitorId, userId: found.user.id, scanId: id }, { done: !!done });
  return NextResponse.json({ ok: true });
}
