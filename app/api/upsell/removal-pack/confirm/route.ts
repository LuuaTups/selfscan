import { NextResponse } from 'next/server';
import { q1 } from '@/lib/db';
import { settlePurchase } from '@/lib/checkout';
import { getUser, getVisitorId } from '@/lib/session';
import { track } from '@/lib/track';

// Called by the browser right after Stripe says the Removal Pack payment succeeded, so the pack opens at once. Verifies with
// Stripe (settlePurchase); the webhook does the same, and both may run at the same time.
export async function POST(req: Request) {
  const { purchaseId } = await req.json().catch(() => ({}));
  const user = await getUser();
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  const p = await q1<{ id: string; scan_id: string; amount: number }>(
    `select id, scan_id, amount from purchases where id = $1 and user_id = $2 and kind = 'upsell' and items @> '["removal_pack"]'::jsonb`,
    [String(purchaseId ?? ''), user.id],
  );
  if (!p) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const r = await settlePurchase(p.id).catch((e) => {
    console.error('[removal-pack confirm]', String(e));
    return { status: 'pending' as const };
  });
  if (r.status === 'paid') await track('purchase', { visitorId: await getVisitorId(), userId: user.id, scanId: p.scan_id }, { items: ['removal_pack'], amount: p.amount });
  return NextResponse.json(r);
}
