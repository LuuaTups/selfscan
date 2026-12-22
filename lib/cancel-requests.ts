import 'server-only';
import { q, q1 } from './db';
import { id } from './ids';
import { APP_URL } from './config';
import { cancelRequestOwnerEmail, sendEmail } from './email';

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
