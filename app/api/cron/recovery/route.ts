import { NextResponse } from 'next/server';
import { q } from '@/lib/db';
import { cronAuthorized } from '@/lib/cron';
import { abandonedEmail, magicLink, recoveryEmail, sendEmail, unsubscribeLink } from '@/lib/email';
import { getFindings, type ScanRow } from '@/lib/scans';
import { confirmed, topSurprising } from '@/lib/scoring';
import { settlePurchase } from '@/lib/checkout';
import { firstName } from '@/lib/target';

/** Emails per run. SMTP sends one every few seconds (lib/email.ts); Resend has no such queue. */
const BATCH = () => (process.env.SMTP_URL && !process.env.RESEND_API_KEY ? 20 : 100);

/**
 * "You were one tap away.": 20 minutes after the checkout was opened with nothing bought. Opt-in only, once per scan.
 * Claimed before it is sent, so two runs at the same time can't both send it. Nothing older than a day: that is no longer "just now".
 */
async function sendAbandoned(): Promise<number> {
  const due = await q<{ id: string }>(
    `select s.id from scans s
      where s.checkout_opened_at <= now() - interval '20 minutes' and s.checkout_opened_at > now() - interval '1 day'
        and s.abandoned_email_sent_at is null and s.email_opt_in and s.contact_email is not null
        and not exists (select 1 from purchases p where p.scan_id = s.id and p.status not in ('pending','abandoned'))
      order by s.checkout_opened_at limit ${BATCH()}`,
  );
  let sent = 0;
  for (const { id } of due) {
    const [scan] = await q<{ contact_email: string }>(
      `update scans set abandoned_email_sent_at = now() where id = $1 and abandoned_email_sent_at is null and email_opt_in and contact_email is not null
          and not exists (select 1 from purchases p where p.scan_id = scans.id and p.status not in ('pending','abandoned')) returning contact_email`,
      [id],
    );
    if (!scan) continue; // bought, unsubscribed or sent in the meantime
    const unsubscribe = await unsubscribeLink(id);
    const mail = abandonedEmail({ link: await magicLink(id), unsubscribe });
    if (await sendEmail(scan.contact_email, mail.subject, mail.html, { unsubscribe })) sent++;
    else await q('update scans set abandoned_email_sent_at = null where id = $1', [id]); // not sent: the next run tries again
  }
  return sent;
}

// Sends due reminder emails and the abandoned-checkout one (opt-in only; stops as soon as they buy). Run every 15 minutes.
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const due = await q<{ id: string; kind: 'r1' | 'r2' | 'r3' | 'r4'; scan_id: string }>(
    `select e.id, e.kind, e.scan_id from emails e join scans s on s.id = e.scan_id
      where e.sent_at is null and e.send_after <= now() and s.email_opt_in and s.contact_email is not null
        and not exists (select 1 from purchases p where p.scan_id = e.scan_id and p.status = 'paid')
      limit ${BATCH()}`,
  );
  // Safety net: payments that were made but never granted (crash, lost webhook) get finished here.
  const stale = await q<{ id: string }>(
    `select id from purchases where status in ('pending','settling') and created_at < now() - interval '3 minutes'
       and created_at > now() - interval '2 days' order by created_at limit 20`,
  );
  for (const p of stale) await settlePurchase(p.id).catch((e) => console.warn('[recovery] settle', p.id, String(e)));

  // Scans that failed while search was down and asked to be emailed: try again (a few per run).
  const retry = await q<ScanRow>(
    `select * from scans where status = 'failed' and fail_reason = 'busy' and notify_ready and created_at > now() - interval '2 days' order by created_at limit 10`,
  );
  const { startScan } = await import('@/lib/scanjob');
  for (const r of retry) startScan(r);

  const abandoned = await sendAbandoned(); // after the safety net above, so a payment it just finished is not "abandoned"

  let sent = 0;
  for (const d of due) {
    const [scan] = await q<ScanRow>('select * from scans where id = $1', [d.scan_id]);
    if (!scan?.contact_email) continue;
    const findings = confirmed(await getFindings(scan)); // the mail says "about you"
    if (!findings.length) continue;
    const unsubscribe = await unsubscribeLink(scan.id);
    const mail = recoveryEmail(d.kind, {
      unsubscribe,
      link: await magicLink(scan.id),
      first: firstName(scan.name),
      total: findings.length,
      locked: Math.max(0, findings.length - topSurprising(findings, 2).length),
      sources: [...new Set(findings.map((f) => f.sourceName))],
      brokers: findings.filter((f) => f.category === 'broker').length,
      score: scan.score,
      createdAt: scan.created_at,
    });
    if (await sendEmail(scan.contact_email, mail.subject, mail.html, { unsubscribe })) {
      await q('update emails set sent_at = now() where id = $1', [d.id]);
      sent++;
    }
  }
  return NextResponse.json({ sent, abandoned, retried: retry.length });
}
