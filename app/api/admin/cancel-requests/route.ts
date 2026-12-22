import { NextResponse } from 'next/server';
import { q1 } from '@/lib/db';
import { adminAuthorized } from '@/lib/admin-auth';
import { APP_URL } from '@/lib/config';

// Marks a cancellation request done after it was cancelled by hand in Stripe. Never touches Stripe.
// Takes the "Mark done" form on /admin (form post → back to /admin) or JSON { key, id }.
export async function POST(req: Request) {
  const isForm = (req.headers.get('content-type') ?? '').includes('form');
  const body: Record<string, unknown> = isForm
    ? Object.fromEntries((await req.formData().catch(() => new FormData())).entries())
    : ((await req.json().catch(() => null)) ?? {});
  if (!adminAuthorized(body.key)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const id = typeof body.id === 'string' ? body.id : '';
  const row = await q1<{ id: string }>(`update cancel_requests set status = 'done', done_at = now() where id = $1 and status = 'open' returning id`, [id]);
  if (isForm) return NextResponse.redirect(`${APP_URL}/admin?key=${encodeURIComponent(String(body.key))}#cancel-requests`, 303);
  return NextResponse.json({ ok: true, updated: !!row });
}
