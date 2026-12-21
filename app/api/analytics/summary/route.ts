import { NextResponse } from 'next/server';
import { analyticsAuthorized } from '@/lib/analytics-auth';
import { analyticsSummary, isRange } from '@/lib/analytics-summary';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  if (!analyticsAuthorized(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const range = new URL(req.url).searchParams.get('range') ?? '7d';
  if (!isRange(range)) return NextResponse.json({ error: 'range must be 24h, 7d, 30d or all' }, { status: 400 });
  return NextResponse.json(await analyticsSummary(range), { headers: { 'Cache-Control': 'no-store' } });
}
