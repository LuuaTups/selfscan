import { NextResponse } from 'next/server';
import { loadScanApi } from '@/lib/scans';
import { isRunning, startScan } from '@/lib/scanjob';
import { scanSnapshot } from '@/lib/scanlive';

export const dynamic = 'force-dynamic';

// Polling fallback for the live scan (used when the event stream is buffered or blocked).
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const found = await loadScanApi(id);
  if (!found) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { scan } = found;
  if (scan.status === 'created' || (scan.status === 'scanning' && !isRunning(id))) startScan(scan);
  const snap = await scanSnapshot(id);
  return NextResponse.json(snap, { headers: { 'Cache-Control': 'no-store' } });
}
