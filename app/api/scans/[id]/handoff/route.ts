import { NextResponse } from 'next/server';
import { loadScanApi } from '@/lib/scans';
import { handoffPath } from '@/lib/magic';

// The link behind "Open in Safari / Chrome" in an in-app browser (Paywall.tsx → InAppHint). The other browser has none of this
// one's cookies, so it gets a short-lived signed link (lib/magic.ts → handoffPath) that reopens this scan there. Owner only.
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const found = await loadScanApi(id);
  if (!found) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ path: await handoffPath(id) }, { headers: { 'Cache-Control': 'no-store' } });
}
