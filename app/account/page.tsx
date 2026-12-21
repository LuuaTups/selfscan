import Link from 'next/link';
import { q } from '@/lib/db';
import { getUser } from '@/lib/session';
import { PAUSE_MONTHS, SKU_META, YEARLY_PRICE, money, REFUND_DAYS, type Sku } from '@/lib/config';
import { addMonths, canDiscount, canPause, type SubRow } from '@/lib/retention';
import { Footer } from '@/components/Footer';
import { AccountActions, BillingButton, CancelButton, EmailSignIn, RefundButton } from './AccountActions';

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

  // Same rule as /api/account/refund.
  const refundable = (p: (typeof purchases)[number]) => p.kind === 'checkout' && !p.refunded_at && Date.now() - new Date(p.created_at).getTime() < REFUND_DAYS * 864e5;

  return (
    <>
    <div className="mx-auto max-w-[680px] pt-8 md:pt-14">
      <Link href="/" className="py-2 text-sm text-mute hover:text-ink">← Home</Link>
      <h1 className="display mt-4 text-[34px] sm:text-[46px]">Your account</h1>
      {user ? (
        <p className="mt-2 text-mute">{user.name} · {user.email}</p>
      ) : (
        <>
          <p className="mt-2 text-mute">You&apos;re not signed in on this browser.</p>
          <EmailSignIn />
          <p className="mt-3 text-sm text-mute">You can still delete everything stored for this browser below.</p>
        </>
      )}

      {subs.length > 0 && (
        <section className="mt-8">
          <h2 className="text-[18px] font-medium tracking-tight">Subscriptions</h2>
          <div className="mt-3 space-y-3">
            {subs.map((s) => {
              const end = day(s.cancel_at ?? s.current_period_end);
              const active = ['active', 'trialing', 'past_due'].includes(s.status);
              const cancelling = active && (s.cancel_at_period_end || !!s.cancel_at);
              const paused = active && !cancelling && !!s.paused_until && new Date(s.paused_until) > new Date();
              return (
                <div
                  key={s.stripe_subscription_id}
                  className={`rounded-2xl border p-4 shadow-[inset_0_1px_0_rgba(255,255,255,.04)] transition-colors sm:p-5 ${active ? 'border-vault-border bg-vault' : 'border-line bg-surface'}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className={`text-[16px] font-medium leading-snug ${active ? '' : 'text-mute'}`}>{SKU_META[s.sku]?.name ?? s.sku}</p>
                    <span className={`mt-0.5 shrink-0 ${!active ? 'pill-muted' : cancelling || paused || s.status === 'past_due' ? 'pill-warn' : 'pill-positive'}`}>
                      {!active ? 'Ended' : cancelling ? `Cancels ${end}` : s.status === 'past_due' ? 'Payment due' : paused ? 'Paused' : 'Active'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-mute">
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
                  {active && !cancelling && (
                    <CancelButton
                      subscriptionId={s.stripe_subscription_id}
                      sku={s.sku}
                      canPause={canPause(s)}
                      canDiscount={canDiscount(s)}
                      pauseMonths={PAUSE_MONTHS}
                      renewsOn={end}
                      renewsAfterPause={s.current_period_end ? day(addMonths(new Date(s.current_period_end), PAUSE_MONTHS)) : null}
                      rescan={s.scan_name ? { name: s.scan_name, city: s.scan_city } : null}
                      refundDays={purchases.some((p) => p.stripe_subscription_id === s.stripe_subscription_id && refundable(p)) ? REFUND_DAYS : null}
                    />
                  )}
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

      {purchases.length > 0 && (
        <section className="mt-8">
          <h2 className="text-[18px] font-medium tracking-tight">Purchases</h2>
          <div className="mt-3 space-y-2">
            {purchases.map((p) => {
              const items: Sku[] = typeof p.items === 'string' ? JSON.parse(p.items) : p.items;
              return (
                <div key={p.id} className="card p-4 text-[14px] transition-colors hover:border-line-strong">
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
                {refundable(p) && <RefundButton purchaseId={p.id} days={REFUND_DAYS} />}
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
