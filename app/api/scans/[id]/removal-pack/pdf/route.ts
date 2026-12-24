import { NextResponse } from 'next/server';
import { getEntitlement, loadScanApi } from '@/lib/scans';
import { loadRemovalPack } from '@/lib/removal-pack-server';
import { generateRemovalPackPdf } from '@/lib/removal-pack';
import { BRAND } from '@/lib/config';

export const dynamic = 'force-dynamic';

// The whole Removal Pack as a PDF: summary, checklist (with done / pending) and the five letters.
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const found = await loadScanApi(id);
  // Signed in, and the pack bought by this account for this scan (getEntitlement reads the account's own purchases).
  if (!found?.user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  const ent = await getEntitlement(found.scan, found.user);
  if (!ent.removalPack) return NextResponse.json({ error: 'Removal Pack not purchased' }, { status: 403 });
  const pdf = generateRemovalPackPdf(await loadRemovalPack(found.scan, found.user), BRAND);
  return new Response(pdf as BodyInit, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="mirror-removal-pack-${id.replace(/[^a-zA-Z0-9_-]/g, '')}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
