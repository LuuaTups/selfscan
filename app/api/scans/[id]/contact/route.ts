import { NextResponse } from 'next/server';
import { q } from '@/lib/db';
import { id as newId } from '@/lib/ids';
import { loadScanApi } from '@/lib/scans';
import { magicLink, sendEmail, savedEmail } from '@/lib/email';
import { track } from '@/lib/track';
import { allowAll, clientIp, HOUR } from '@/lib/ratelimit';

// "Where should we send your results link?" — asked during the scan wait.
// The link email is the service they asked for; reminders only with the (unticked) opt-in.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const found = await loadScanApi(id);
  if (!found) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const email = String(body.email ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 200) {
    return NextResponse.json({ error: 'Check your email address.' }, { status: 400 });
  }
  // Each call sends an email: cap it so nobody can use the form to mail strangers (and hurt our sender reputation).
  if (!allowAll([[`contact:scan:${id}`, 3, HOUR], [`contact:ip:${clientIp(req)}`, 8, HOUR]])) {
    return NextResponse.json({ error: 'Too many emails sent. Try again later.' }, { status: 429 });
  }
  const optIn = !!body.optIn;
  const notifyReady = !!body.notifyReady && found.scan.status === 'failed';
  await q('update scans set contact_email = $2, email_opt_in = $3, notify_ready = notify_ready or $4 where id = $1', [id, email, optIn, notifyReady]);

  // While search is down we don't send the link now — the "ready" email goes out when the retry finishes.
  if (!notifyReady) {
    const link = await magicLink(id);
    const mail = savedEmail(found.scan.name, link);
    await sendEmail(email, mail.subject, mail.html).catch(() => false);
  }

  if (optIn) {
    // Real reminders tied to real dates: 1h, 24h, 72h, and before the 30-day deletion.
    for (const [kind, hours] of [['r1', 1], ['r2', 24], ['r3', 72], ['r4', 24 * 23]] as const) {
      await q(
        `insert into emails (id, scan_id, kind, send_after) values ($1,$2,$3, now() + ($4 || ' hours')::interval) on conflict do nothing`,
        [newId('em'), id, kind, String(hours)],
      );
    }
  }
  await track('email_captured', { visitorId: found.visitorId, userId: found.user?.id, scanId: id }, { optIn });
  return NextResponse.json({ ok: true });
}
