import Link from 'next/link';
import { q } from '@/lib/db';
import { getUser } from '@/lib/session';
import { SKU_META, YEARLY_PRICE, money, type Sku } from '@/lib/config';
import type { SubRow } from '@/lib/retention';
import { Footer } from '@/components/Footer';
import { AccountActions, BillingButton, CancelSubscription, EmailSignIn } from './AccountActions';

export const metadata = { title: 'Your account' };

const day = (d: Date | string | null) => (d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—');

export default async function Account() {
  const user = await getUser();
  const subs = user
    ? await q<SubRow & { current_period_end: string | null; paused_until: string | null; scan_name: string | null; scan_city: string | null }>(
        `select x.stripe_subscription_id, x.sku, x.status, x.current_period_end, x.cancel_at_period_end, x.paused_at, x.paused_until, x.discounted_at, x.cancel_at,
                s.name as scan_name, s.city as scan_city
           from subscriptions x left join scans s on s.id = x.scan_id where x.user_id = $1 order by x.created_at desc`,
        [user.id],
      )
    : [];
  const purchases = user
    ? await q<{ id: string; kind: string; items: Sku[] | string; amount: number; currency: string; created_at: string; scan_id: string | null; refunded_at: string | null; stripe_subscription_id: string | null }>(
        `select id, kind, items, amount, currency, created_at, scan_id, refunded_at, stripe_subscription_id from purchases where user_id = $1 and status in ('paid','refunded') order by created_at desc`,
        [user.id],
      )
    : [];

  const who = [user?.name, user?.email].filter(Boolean).join(' · ');
  // Open cancellation requests for this account's subscriptions (they are cancelled by hand).
  const requested = new Map(
    (user
      ? await q<{ stripe_subscription_id: string; created_at: string }>(
          `select stripe_subscription_id, min(created_at) as created_at from cancel_requests
            where status = 'open' and stripe_subscription_id is not null and (user_id = $1 or stripe_subscription_id in (select stripe_subscription_id from subscriptions where user_id = $1))
            group by stripe_subscription_id`,
          [user.id],
        )
      : []
    ).map((r) => [r.stripe_subscription_id, r.created_at] as const),
  );
  const hasLive = subs.some((s) => ['active', 'trialing', 'past_due'].includes(s.status) && !s.cancel_at_period_end && !s.cancel_at);

  return (
    <>
    <div className="mx-auto max-w-[680px] pt-8 md:pt-14">
      <Link href="/" className="py-2 text-sm text-mute hover:text-ink">← Home</Link>
      <h1 className="display mt-5 text-[46px] sm:text-[64px]">Your account</h1>
      {user ? (
        who && <p className="mt-3 text-mute [overflow-wrap:anywhere]">{who}</p>
      ) : (
        <>
          <p className="mt-2 text-mute">You&apos;re not signed in on this browser.</p>
          <EmailSignIn />
          <p className="mt-3 text-sm text-mute">You can still delete everything stored for this browser below.</p>
        </>
      )}

      {subs.length > 0 && (
        <section className="mt-12">
          <h2 className="font-display text-[30px] leading-tight">Subscriptions</h2>
          <div className="mt-3 border-b border-line">
            {subs.map((s) => {
              const end = day(s.cancel_at ?? s.current_period_end);
              const active = ['active', 'trialing', 'past_due'].includes(s.status);
              const cancelling = active && (s.cancel_at_period_end || !!s.cancel_at);
              const paused = active && !cancelling && !!s.paused_until && new Date(s.paused_until) > new Date();
              return (
                <div
                  key={s.stripe_subscription_id}
                  className="border-t border-line py-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className={`text-[17px] font-medium leading-snug ${active ? '' : 'text-mute'}`}>{SKU_META[s.sku]?.name ?? s.sku}</p>
                    <span className={`mt-0.5 shrink-0 ${!active ? 'pill-muted' : cancelling || paused || s.status === 'past_due' ? 'pill-warn' : 'pill-positive'}`}>
                      {!active ? 'Ended' : cancelling ? `Cancels ${end}` : s.status === 'past_due' ? 'Payment due' : paused ? 'Paused' : 'Active'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-mute">
                    {!active
                      ? 'No further charges.'
                      : cancelling
                        ? `You keep access until ${end}. No further charges.`
                        : s.status === 'past_due'
                          ? 'The last payment did not go through. Update your card below to keep your plan.'
                          : paused
                            ? `Paused until ${day(s.paused_until)}. No re-scans until then, and your report stays open. Next charge ${end}.`
                          : s.sku === 'basic_year'
                            ? `${YEARLY_PRICE} · renews ${end} at the same price`
                            : `Renews ${end}`}
                  </p>
                  {active && !cancelling && requested.has(s.stripe_subscription_id) && (
                    <p className="mt-3 text-sm leading-relaxed text-silver">
                      Cancellation requested on {day(requested.get(s.stripe_subscription_id)!)}. It will be cancelled within 2 business days and you won&apos;t be charged again.
                    </p>
                  )}
                  {active && !cancelling && !requested.has(s.stripe_subscription_id) && <CancelSubscription email={user?.email ?? null} />}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {user?.stripe_customer_id && (
        <div className="mt-4">
          <BillingButton />
        </div>
      )}

      {!hasLive && (
        <section className="mt-12">
          <h2 className="font-display text-[30px] leading-tight">Cancel a subscription</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-mute">
            Subscribed on another device or browser? Send a cancellation request with the email you subscribed with.
          </p>
          <CancelSubscription email={user?.email ?? null} />
        </section>
      )}

      {purchases.length > 0 && (
        <section className="mt-12">
          <h2 className="font-display text-[30px] leading-tight">Purchases</h2>
          <div className="mt-3 border-b border-line">
            {purchases.map((p) => {
              const items: Sku[] = typeof p.items === 'string' ? JSON.parse(p.items) : p.items;
              return (
                <div key={p.id} className="border-t border-line py-4 text-[15px]">
                <div className="flex items-center justify-between gap-3">
                  <span>
                    {items.map((i) => SKU_META[i]?.name ?? i).join(' + ')}
                    {p.refunded_at && <span className="pill-muted ml-2">Refunded</span>}
                  </span>
                  {p.scan_id ? (
                    <Link href={`/s/${p.scan_id}/report`} className="link num shrink-0">{money(p.amount, p.currency)} ›</Link>
                  ) : (
                    <span className="num shrink-0">{money(p.amount, p.currency)}</span>
                  )}
                </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <AccountActions signedIn={!!user} />
    </div>
    <Footer />
    </>
  );
}
