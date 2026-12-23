import { NextResponse } from 'next/server';
import { loadScanApi } from '@/lib/scans';
import { scanOutcome } from '@/lib/outcome';
import { exposureScore } from '@/lib/scoring';
import { shareTokenFor } from '@/lib/score-shares';
import { APP_URL } from '@/lib/config';
import { HOUR, allowAll, clientIp } from '@/lib/ratelimit';

// "Share my score" on the results page (app/s/[id]/results/ScoreShare.tsx). Owner only, finished scans only. Returns the public
// /score/<token> link: the token is random and the page behind it holds numbers only, never the scan id.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const found = await loadScanApi(id);
  if (!found || found.scan.status !== 'done') return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!allowAll([[`scoreshare:scan:${id}`, 20, HOUR], [`scoreshare:ip:${clientIp(req)}`, 40, HOUR]])) {
    return NextResponse.json({ error: 'Too many tries. Please wait a while and try again.' }, { status: 429 });
  }
  // The same score and counts the results page shows.
  const { findings, directories, counts } = await scanOutcome(found.scan);
  const token = await shareTokenFor(id, exposureScore([...findings, ...directories]), counts);
  return NextResponse.json({ url: `${APP_URL}/score/${token}` });
}
