import Link from 'next/link';
import { q } from '@/lib/db';
import { getUser } from '@/lib/session';
import { SKU_META, YEARLY_PRICE, money, REFUND_DAYS, SUPPORT_EMAIL, type Sku } from '@/lib/config';
import { Footer } from '@/components/Footer';
import { AccountActions, BillingButton, CancelButton, EmailSignIn, RefundButton } from './AccountActions';

export const metadata = { title: 'Your account' };

export default async function Account() {
  const user = await getUser();
  const subs = user
    ? await q<{ stripe_subscription_id: string; sku: Sku; status: string; current_period_end: string | null; cancel_at_period_end: boolean; paused_at: string | null; cancel_at: string | null }>(
        `select stripe_subscription_id, sku, status, current_period_end, cancel_at_period_end, paused_at, cancel_at from subscriptions where user_id = $1 order by created_at desc`,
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
              const endsAt = s.cancel_at ?? s.current_period_end;
              const end = endsAt ? new Date(endsAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
              const active = ['active', 'trialing', 'past_due'].includes(s.status);
              const cancelling = active && (s.cancel_at_period_end || !!s.cancel_at);
              return (
                <div
                  key={s.stripe_subscription_id}
                  className={`rounded-2xl border p-4 shadow-[inset_0_1px_0_rgba(255,255,255,.04)] transition-colors sm:p-5 ${active ? 'border-vault-border bg-vault' : 'border-line bg-surface'}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className={`text-[16px] font-medium leading-snug ${active ? '' : 'text-mute'}`}>{SKU_META[s.sku]?.name ?? s.sku}</p>
                    <span className={`mt-0.5 shrink-0 ${!active ? 'pill-muted' : cancelling || s.status === 'past_due' ? 'pill-warn' : 'pill-positive'}`}>
                      {!active ? 'Ended' : cancelling ? `Cancels ${end}` : s.status === 'past_due' ? 'Payment due' : 'Active'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-mute">
                    {!active
                      ? 'No further charges.'
                      : cancelling
                        ? `You keep access until ${end}. No further charges.`
                        : s.status === 'past_due'
                          ? 'The last payment did not go through. Update your card below to keep your plan.'
                          : s.sku === 'basic_year'
                            ? `${YEARLY_PRICE} · renews ${end} at the same price`
                            : `Renews ${end}`}
                  </p>
                  {active && !cancelling && (
                    <CancelButton
                      subscriptionId={s.stripe_subscription_id}
                      sku={s.sku}
                      canPause={s.sku === 'basic' && s.status === 'active' && !s.paused_at}
                      refundPurchaseId={purchases.find((p) => p.stripe_subscription_id === s.stripe_subscription_id && refundable(p))?.id ?? null}
                      refundDays={REFUND_DAYS}
                      supportEmail={SUPPORT_EMAIL}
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
