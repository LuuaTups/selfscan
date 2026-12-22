import { NextResponse, after } from 'next/server';
import { q, q1 } from '@/lib/db';
import { clearSession, getUser, getVisitorId } from '@/lib/session';
import { stripe } from '@/lib/stripe';
import { clientIp } from '@/lib/ratelimit';
import { PAID_LIVE, notifyOwner, recordCancelRequest } from '@/lib/cancel-requests';

// GDPR erasure: deletes every scan, finding and behaviour event, and the account's personal details.
//
// A PAID subscription is never cancelled here (cancelling is by request only, done by hand in Stripe): a cancellation request is
// filed for it instead and the owner is emailed. Only unpaid 'incomplete' checkouts are cancelled, so their payment form can't
// be completed later.
//
// The users row is anonymised rather than deleted when it has billing records: subscriptions, purchases and removal_requests
// reference it with "on delete cascade", and the webhook recognises our own subscriptions/payments by those rows (ours()).
// Deleting it would make a still-running subscription look like another business's to the webhook.
// (Stripe keeps its own payment records as required for accounting.)
export async function POST(req: Request) {
  const [user, visitorId] = await Promise.all([getUser(), getVisitorId()]);
  // Behaviour events carry a browser id of their own, so they are found through the scans they mention. Runs before the scans go.
  const forgetBehaviour = () =>
    q(
      `delete from analytics_events where visitor_id in (
         select a.visitor_id from analytics_events a join scans s on s.id = a.metadata_json->>'scanId'
         where s.visitor_id = $1 or s.user_id = $2)`,
      [visitorId, user?.id ?? null],
    );
  let cancelRequested = false;
  if (user) {
    // Every subscription of this account we know of, with the best status we have (Stripe's when it answers, else ours).
    const status = new Map<string, string>();
    const rows = await q<{ stripe_subscription_id: string; status: string }>('select stripe_subscription_id, status from subscriptions where user_id = $1', [user.id]);
    for (const r of rows) status.set(r.stripe_subscription_id, r.status);
    if (user.stripe_customer_id) {
      const list = await stripe().subscriptions.list({ customer: user.stripe_customer_id, status: 'all', limit: 100 }).catch(() => null);
      for (const x of list?.data ?? []) status.set(x.id, x.status);
    }

    // Unpaid checkouts only: nothing was charged, so ending them cancels no paid plan. Best effort (Stripe expires them after a day).
    for (const [subId, st] of status) {
      if (st !== 'incomplete') continue;
      await stripe().subscriptions.cancel(subId).catch((e) => console.warn('[delete] cancel incomplete', subId, String(e).slice(0, 200)));
    }

    // Paid and live: file a cancellation request for each one, to be cancelled by hand.
    const paid = [...status].filter(([, st]) => PAID_LIVE.includes(st));
    if (paid.length) {
      const email =
        user.email ??
        (await q1<{ contact_email: string }>(`select contact_email from scans where user_id = $1 and contact_email is not null order by created_at desc limit 1`, [user.id]))?.contact_email ??
        `(no email on file — account ${user.id})`;
      const ip = clientIp(req);
      for (const [subId, st] of paid) {
        const match = { userId: user.id, subscriptionId: subId, customerId: user.stripe_customer_id, status: st };
        const r = await recordCancelRequest({ email, source: 'account_deleted', reason: 'account_deleted', ip, match });
        after(() => notifyOwner({ email, source: 'account_deleted', reason: 'account_deleted', match, createdAt: r.createdAt }));
      }
      cancelRequested = true;
    }

    await forgetBehaviour();
    await q('delete from scans where user_id = $1', [user.id]);
    await q('delete from events where user_id = $1', [user.id]);
    const billing = await q1(
      `select 1 where exists (select 1 from subscriptions where user_id = $1) or exists (select 1 from purchases where user_id = $1)
                   or exists (select 1 from removal_requests where user_id = $1)`,
      [user.id],
    );
    if (billing) {
      // Keep id, stripe_customer_id and the billing rows; drop everything that identifies the person.
      await q(
        `update users set email = null, name = null, marketing_opt_in = false, provider = 'deleted', provider_sub = 'deleted:' || id where id = $1`,
        [user.id],
      );
      await q('update purchases set payer_name = null where user_id = $1', [user.id]);
    } else {
      await q('delete from users where id = $1', [user.id]);
    }
    await clearSession();
  }
  if (!user) await forgetBehaviour();
  await q('delete from scans where visitor_id = $1', [visitorId]);
  await q('delete from events where visitor_id = $1', [visitorId]);
  return NextResponse.json({ ok: true, cancelRequested });
}
