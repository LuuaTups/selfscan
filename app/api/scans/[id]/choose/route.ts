import { NextResponse } from 'next/server';
import { chooseCandidate, loadScanApi } from '@/lib/scans';
import { track } from '@/lib/track';
import { q1 } from '@/lib/db';

// Step 4 "Which one is you?"
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const found = await loadScanApi(id);
  if (!found) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  // Once anything was paid (or auto-refunded) for this report, the person it's about is fixed.
  const bought = await q1(`select 1 from purchases where scan_id = $1 and status in ('paid','settling','refunded','refunded_mismatch','disputed') limit 1`, [id]);
  if (bought) return NextResponse.json({ error: 'This report is already unlocked for one person.' }, { status: 409 });
  const { candidateId } = await req.json().catch(() => ({}));
  try {
    await chooseCandidate(found.scan, String(candidateId));
  } catch {
    return NextResponse.json({ error: 'Pick one of the profiles.' }, { status: 400 });
  }
  await track('candidate_chosen', { visitorId: found.visitorId, userId: found.user?.id, scanId: id }, { candidateId });
  return NextResponse.json({ ok: true });
}
