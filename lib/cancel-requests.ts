import 'server-only';
import { q, q1 } from './db';
import { id } from './ids';
import { APP_URL } from './config';
import { cancelRequestOwnerEmail, cancelRequestReceivedEmail, sendEmail } from './email';

// Cancelling is by request only. Nothing a customer can trigger cancels or refunds a paid subscription in Stripe:
// the request is stored here, the owner is emailed, and the owner cancels by hand in Stripe (then marks it done on /admin).

/** Who processes cancellation requests. */
export const OWNER_EMAIL = 'robin@paradiis.ee';

/** Paid subscriptions that are still live: never cancelled by the app, only by hand. */
export const PAID_LIVE = ['active', 'trialing', 'past_due', 'unpaid', 'paused'];

export type CancelSource = '/account' | '/cancel' | 'account_deleted';
export type SubMatch = { userId: string | null; subscriptionId: string; customerId: string | null; status: string | null };

/** Stores one request. Never touches Stripe. */
export async function recordCancelRequest(r: {
  email: string;
  source: CancelSource;
  reason: string | null;
  ip: string | null;
  match: SubMatch | null;
  userId?: string | null;
}): Promise<{ id: string; createdAt: Date }> {
  const reqId = id('cr');
  const row = await q1<{ created_at: string }>(
    `insert into cancel_requests (id, email, user_id, stripe_subscription_id, stripe_customer_id, reason, ip, source, subscription_status)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning created_at`,
    [reqId, r.email, r.match?.userId ?? r.userId ?? null, r.match?.subscriptionId ?? null, r.match?.customerId ?? null, r.reason, r.ip, r.source, r.match?.status ?? null],
  );
  return { id: reqId, createdAt: row ? new Date(row.created_at) : new Date() };
}

/** Emails the owner. Failures are logged, never thrown: the request is already stored and shows on /admin. */
export async function notifyOwner(r: { email: string; source: CancelSource; reason: string | null; match: SubMatch | null; createdAt: Date }) {
  const m = cancelRequestOwnerEmail({ ...r, adminLink: `${APP_URL}/admin#cancel-requests` });
  const ok = await sendEmail(OWNER_EMAIL, m.subject, m.html).catch((e) => {
    console.error('[cancel-request] owner email', String(e).slice(0, 200));
    return false;
  });
  if (!ok) console.error(`[cancel-request] owner email not sent for ${r.email}`);
}

/**
 * The subscription a request is about, matched by email: the account's email (case-insensitive), or the email a scan was run
 * for / left during a scan → its account's or scan's subscriptions. A signed-in requester's own subscriptions are candidates
 * too. Live ones first, then the signed-in user's, then the newest. Read-only; the result is never shown to the client.
 */
export async function matchSubscription(email: string, sessionUserId: string | null): Promise<SubMatch | null> {
  const row = await q1<{ stripe_subscription_id: string; status: string; user_id: string; stripe_customer_id: string | null }>(
    `with cand_scans as (
       select id, user_id from scans where lower(contact_email) = $1 or lower(name) = $1
     ), cand_users as (
       select id from users where lower(email) = $1
       union select user_id from cand_scans where user_id is not null
       union select $2::text where $2::text is not null
     )
     select x.stripe_subscription_id, x.status, x.user_id, u.stripe_customer_id
       from subscriptions x left join users u on u.id = x.user_id
      where x.user_id in (select id from cand_users) or x.scan_id in (select id from cand_scans)
      order by (x.status in ('active','trialing','past_due')) desc, coalesce(x.user_id = $2::text, false) desc, x.created_at desc
      limit 1`,
    [email.toLowerCase(), sessionUserId],
  );
  return row ? { userId: row.user_id, subscriptionId: row.stripe_subscription_id, customerId: row.stripe_customer_id, status: row.status } : null;
}

/**
 * Confirms the request to the customer, at most once a day per address (so the form can't be used to mail-bomb someone).
 * Failures are logged, never thrown.
 */
export async function confirmToCustomer(requestId: string, email: string) {
  const recent = await q1(
    `select 1 from cancel_requests where lower(email) = $1 and customer_emailed and created_at > now() - interval '1 day' limit 1`,
    [email.toLowerCase()],
  );
  if (recent) return;
  await q('update cancel_requests set customer_emailed = true where id = $1', [requestId]);
  const m = cancelRequestReceivedEmail();
  const ok = await sendEmail(email, m.subject, m.html).catch((e) => {
    console.error('[cancel-request] customer email', String(e).slice(0, 200));
    return false;
  });
  if (!ok) console.error(`[cancel-request] confirmation not sent to ${email}`);
}
