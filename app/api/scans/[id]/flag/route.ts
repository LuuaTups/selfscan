import { NextResponse } from 'next/server';
import { q } from '@/lib/db';
import { loadScanApi } from '@/lib/scans';
import { track } from '@/lib/track';
import { isConcern } from '@/lib/config';

// Marks funnel moments: 'paywall' (first view), 'concern' (why they're checking: no longer asked, still accepted from tabs opened before that).
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const found = await loadScanApi(id);
  if (!found) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { flag, value } = await req.json().catch(() => ({}));
  const ids = { visitorId: found.visitorId, userId: found.user?.id, scanId: id };
  if (flag === 'paywall') {
    await q('update scans set paywall_viewed_at = coalesce(paywall_viewed_at, now()) where id = $1', [id]);
    await track('paywall_view', ids);
  } else if (flag === 'concern' && isConcern(value)) {
    await q('update scans set concern = $2 where id = $1', [id, value]);
    await track('concern', ids, { concern: value });
  } else return NextResponse.json({ error: 'Unknown flag' }, { status: 400 });
  return NextResponse.json({ ok: true });
}
