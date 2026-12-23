import 'server-only';
import { q, q1 } from './db';
import { id } from './ids';
import { APP_URL } from './config';
import { leakAlertEmail, leakAlertWelcomeEmail, sendEmail } from './email';
import { leakAlertUnsubscribeLink } from './magic';
import { breachKeys, describeBreaches } from './search/signals';

// Free leak alerts: single opt-in on the results page (POST /api/leak-alerts), a weekly check per address against XposedOrNot
// (/api/cron/leak-alerts, run daily, a few addresses per run), and one email only when a breach appears that wasn't there before.

/** Days between two checks of the same address. */
export const CHECK_EVERY_DAYS = 7;
/** Per cron run. The XposedOrNot quota (25 an hour, 100 a day per server IP) is shared with live scans. */
export const MAX_CHECKS_PER_RUN = 8;

/** Domains that can never receive mail (RFC 2606/6761). Opt-ins on them are test rows and are never mailed or checked. */
export function isReservedEmail(email: string) {
  const domain = email.slice(email.lastIndexOf('@') + 1).toLowerCase();
  return ['example.com', 'example.org', 'example.net', 'localhost'].includes(domain) || /\.(test|invalid|example|localhost)$/.test(domain);
}

/** "j***@gmail.com": enough to tell rows apart in a log, never the full address. */
export const maskEmail = (email: string) => {
  const at = email.lastIndexOf('@');
  return at > 0 ? `${email[0]}***${email.slice(at)}` : '***';
};

/** Every leak-alert email goes through here: one-click List-Unsubscribe header, and nothing sent to reserved domains. */
async function sendLeakEmail(optinId: string, email: string, make: (unsubscribe: string) => { subject: string; html: string }) {
  const unsubscribe = await leakAlertUnsubscribeLink(optinId);
  const m = make(unsubscribe);
  if (isReservedEmail(email)) {
    console.log(`[leak-alerts] not sent (reserved domain) to=${maskEmail(email)} subject="${m.subject}"`);
    return true;
  }
  return sendEmail(email, m.subject, m.html, { unsubscribe }).catch((e) => {
    console.error('[leak-alerts] send', String(e).slice(0, 200));
    return false;
  });
}

/**
 * Stores the opt-in. A new address, or one that had unsubscribed and now asks again (fresh consent), gets the welcome email and
 * a fresh baseline; an address that is already on the list is left as it is. The caller answers the same in every case.
 */
export async function optIn(r: { email: string; scanId: string; ip: string | null; source: 'results' }): Promise<{ id: string; welcome: boolean }> {
  const isTest = isReservedEmail(r.email);
  const had = await q1<{ id: string; unsubscribed_at: string | null }>('select id, unsubscribed_at from leak_alert_optins where lower(email) = $1', [r.email]);
  if (had && !had.unsubscribed_at) return { id: had.id, welcome: false };
  if (had) {
    // Back after an unsubscribe: what changed while they were away isn't "new since you signed up", so the baseline restarts.
    await q(
      `update leak_alert_optins set unsubscribed_at = null, consent_at = now(), scan_id = $2, ip = $3, source = $4, is_test = $5,
         known_breaches = null, last_checked_at = null where id = $1`,
      [had.id, r.scanId, r.ip, r.source, isTest],
    );
    return { id: had.id, welcome: true };
  }
  const optinId = id('la');
  const row = await q1<{ id: string }>(
    `insert into leak_alert_optins (id, email, scan_id, source, consent_at, ip, is_test) values ($1,$2,$3,$4,now(),$5,$6)
     on conflict ((lower(email))) do nothing returning id`,
    [optinId, r.email, r.scanId, r.source, r.ip, isTest],
  );
  // Lost a race with a second tap: the other request sends the welcome.
  return row ? { id: row.id, welcome: true } : { id: optinId, welcome: false };
}

export async function sendWelcome(optinId: string, email: string) {
  const ok = await sendLeakEmail(optinId, email, (unsubscribe) => leakAlertWelcomeEmail({ unsubscribe }));
  if (!ok) console.error(`[leak-alerts] welcome not sent to ${maskEmail(email)}`);
}

/** Marks the row unsubscribed (kept, so the address is never mailed again unless it signs up again). */
export async function unsubscribe(optinId: string) {
  await q('update leak_alert_optins set unsubscribed_at = coalesce(unsubscribed_at, now()) where id = $1', [optinId]);
}

/**
 * One cron run: the addresses due for a check, oldest first, at most MAX_CHECKS_PER_RUN. The first check of an address only
 * stores what it is in (no email). Later checks email once about breaches that weren't there before. A check that fails
 * (quota, outage, BREACH_CHECK=off) ends the run: the rest wait for tomorrow, and the failed one keeps its place in the queue.
 */
export async function runLeakAlerts(): Promise<{ checked: number; baselines: number; alerts: number; stopped: boolean }> {
  const due = await q<{ id: string; email: string; known_breaches: string[] | null }>(
    `select id, email, known_breaches from leak_alert_optins
      where unsubscribed_at is null and not is_test
        and (last_checked_at is null or last_checked_at < now() - ($1 || ' days')::interval)
      order by last_checked_at asc nulls first, created_at asc
      limit $2`,
    [String(CHECK_EVERY_DAYS), MAX_CHECKS_PER_RUN],
  );
  const out = { checked: 0, baselines: 0, alerts: 0, stopped: false };
  for (const row of due) {
    const keys = await breachKeys(row.email);
    if (!keys) {
      out.stopped = true;
      break;
    }
    out.checked++;
    const known = Array.isArray(row.known_breaches) ? row.known_breaches : null;
    if (!known) {
      await q('update leak_alert_optins set known_breaches = $2::jsonb, last_checked_at = now() where id = $1', [row.id, JSON.stringify(keys)]);
      out.baselines++;
      continue;
    }
    const seen = new Set(known);
    const fresh = keys.filter((k) => !seen.has(k));
    if (fresh.length) {
      // Unsubscribed between the select and now? Then nothing goes out.
      const still = await q1('select 1 from leak_alert_optins where id = $1 and unsubscribed_at is null', [row.id]);
      if (still) {
        const { named, unnamed } = await describeBreaches(fresh);
        const ok = await sendLeakEmail(row.id, row.email, (unsubscribe) => leakAlertEmail({ named, unnamed, scanLink: APP_URL, unsubscribe }));
        if (!ok) {
          // Baseline left as it was, so the same breaches are tried again at the next check.
          console.error(`[leak-alerts] alert not sent to ${maskEmail(row.email)}`);
          await q('update leak_alert_optins set last_checked_at = now() where id = $1', [row.id]);
          continue;
        }
        out.alerts++;
        await q('update leak_alert_optins set last_alert_at = now(), alerts_sent = alerts_sent + 1 where id = $1', [row.id]);
      }
    }
    // Kept as a union: a breach that drops out of an answer and comes back later is not news, so it never alerts twice.
    await q('update leak_alert_optins set known_breaches = $2::jsonb, last_checked_at = now() where id = $1', [row.id, JSON.stringify([...new Set([...known, ...keys])])]);
  }
  return out;
}
