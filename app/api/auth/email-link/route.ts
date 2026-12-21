import { NextResponse } from 'next/server';
import { q } from '@/lib/db';
import { magicLink, sendEmail, signInEmail } from '@/lib/email';
import { BRAND } from '@/lib/config';
import { allowAll, clientIp, HOUR } from '@/lib/ratelimit';

// "Already paid? Email me a sign-in link" — for a new phone, a cleared browser or the in-app browser that forgot them.
// Always answers OK (doesn't reveal whether an email has an account).
export async function POST(req: Request) {
  const { email: raw } = await req.json().catch(() => ({}));
  const email = String(raw ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 200) return NextResponse.json({ error: 'Check your email address.' }, { status: 400 });
  if (!allowAll([[`signin:ip:${clientIp(req)}`, 6, HOUR], [`signin:email:${email}`, 3, HOUR]])) return NextResponse.json({ ok: true });

  const rows = await q<{ user_id: string; scan_id: string }>(
    `select p.user_id, p.scan_id from purchases p join users u on u.id = p.user_id
      where lower(u.email) = $1 and p.kind = 'checkout' and p.status = 'paid' and p.scan_id is not null
      order by p.created_at desc limit 1`,
    [email],
  );
  if (rows[0]) {
    const link = await magicLink(rows[0].scan_id, 'report', rows[0].user_id);
    await sendEmail(
      email,
      `Your ${BRAND} sign-in link`,
      signInEmail(link),
    ).catch(() => false);
  }
  return NextResponse.json({ ok: true });
}
