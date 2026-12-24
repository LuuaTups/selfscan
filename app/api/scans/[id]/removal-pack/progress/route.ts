import { NextResponse } from 'next/server';
import { q } from '@/lib/db';
import { getEntitlement, loadScanApi } from '@/lib/scans';
import { loadRemovalPack } from '@/lib/removal-pack-server';

// A tick on the Removal Pack checklist, saved per scan and account. Returns the updated progress.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const found = await loadScanApi(id);
  if (!found?.user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  const ent = await getEntitlement(found.scan, found.user);
  if (!ent.removalPack) return NextResponse.json({ error: 'Removal Pack not purchased' }, { status: 403 });
  const { itemKey, done } = await req.json().catch(() => ({}));
  const key = String(itemKey ?? '');
  const pack = await loadRemovalPack(found.scan, found.user);
  if (!pack.items.some((i) => i.key === key)) return NextResponse.json({ error: 'Unknown item' }, { status: 404 });
  await q(
    `insert into removal_pack_progress (scan_id, user_id, item_key, done, updated_at) values ($1,$2,$3,$4,now())
     on conflict (scan_id, user_id, item_key) do update set done = excluded.done, updated_at = now()`,
    [id, found.user.id, key, !!done],
  );
  const progress = Object.fromEntries(pack.items.map((i) => [i.key, i.key === key ? !!done : i.done]));
  const doneCount = Object.values(progress).filter(Boolean).length;
  return NextResponse.json({ ok: true, progress, done: doneCount, total: pack.items.length });
}
