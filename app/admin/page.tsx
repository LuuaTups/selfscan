import { notFound } from 'next/navigation';
import { q } from '@/lib/db';
import { adminAuthorized as authorized } from '@/lib/admin-auth';
import { money, PRICES, CURRENCY } from '@/lib/config';

export const metadata = { title: 'Stats', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

// Funnel + money dashboard. Open with /admin?key=ADMIN_KEY (from .env.production).

type Row = Record<string, string | number | null>;
const n = (v: unknown) => Number(v ?? 0);
const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : '–');

export default async function Admin({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  if (!authorized(sp.key)) notFound();
  const days = Math.min(90, Math.max(1, Number(sp.days ?? 7)));
  const since = `now() - interval '${days} days'`;

  const [funnel] = await q<Row>(`
    select
      (select count(*) from scans where created_at > ${since}) as scans,
      (select count(*) from scans s where created_at > ${since} and status = 'done' and exists (select 1 from findings f where f.scan_id = s.id and f.signal is distinct from 'coverage')) as with_results,
      (select count(distinct scan_id) from events where created_at > ${since} and name = 'screen_view' and props->>'screen' = 'results') as teaser,
      (select count(distinct scan_id) from events where created_at > ${since} and name = 'paywall_view') as paywall,
      (select count(distinct scan_id) from events where created_at > ${since} and name = 'checkout_start') as checkout,
      (select count(*) from purchases where created_at > ${since} and kind = 'checkout' and status = 'paid') as buyers,
      (select coalesce(sum(amount),0) from purchases where created_at > ${since} and status = 'paid' and refunded_at is null) as revenue,
      (select coalesce(sum(amount),0) from purchases where created_at > ${since} and kind = 'upsell' and status = 'paid' and refunded_at is null) as upsell_revenue,
      (select count(*) from purchases where created_at > ${since} and (refunded_at is not null)) as refunds,
      (select count(*) from purchases where created_at > ${since} and status = 'refunded_mismatch') as name_mismatch,
      (select count(*) from purchases where created_at > ${since} and status = 'disputed') as disputes,
      (select count(*) from scans where created_at > ${since} and contact_email is not null) as emails,
      (select count(*) from events where created_at > ${since} and name = 'exit_offer_view') as exit_offers
  `);

  const subs = await q<Row>(`select sku, count(*) as n, count(*) filter (where cancel_at_period_end) as cancelling from subscriptions where status in ('active','trialing','past_due') group by sku order by sku`);
  // Yearly plans count as 1/12 per month.
  const mrr = subs.reduce((a, s) => a + (n(s.n) * (PRICES[s.sku as 'basic'] ?? 0)) / (String(s.sku).endsWith('_year') ? 12 : 1), 0);

  const byHook = await q<Row>(`
    select coalesce(s.hook, '(none)') as hook, count(*) as scans,
      count(distinct p.scan_id) filter (where p.kind = 'checkout' and p.status = 'paid') as buyers,
      coalesce(sum(p.amount) filter (where p.status = 'paid' and p.refunded_at is null), 0) as revenue
    from scans s left join purchases p on p.scan_id = s.id
    where s.created_at > ${since} group by 1 order by scans desc`);

  const byVariant = await q<Row>(`
    select k as flag, v as variant,
      count(distinct scan_id) filter (where name = 'paywall_view') as paywall,
      count(distinct scan_id) filter (where name = 'purchase') as buyers
    from events, jsonb_each_text(coalesce(flags, '{}'::jsonb)) as f(k, v)
    where created_at > ${since} and name in ('paywall_view','purchase')
    group by 1, 2 order by 1, 2`);

  const plans = await q<Row>(`
    select items::text as items, count(*) as n, sum(amount) as amount from purchases
    where created_at > ${since} and kind = 'checkout' and status = 'paid' group by 1 order by n desc`);

  const recent = await q<Row>(`
    select p.created_at, p.kind, p.items::text as items, p.amount, p.status, p.refunded_at, s.hook
    from purchases p left join scans s on s.id = p.scan_id order by p.created_at desc limit 25`);

  // Cancellation requests: every open one, then the latest done ones. Cancelled by hand in Stripe, then marked done here.
  const cancelRequests = await q<Row>(`
    (select id, created_at, email, stripe_subscription_id, stripe_customer_id, subscription_status, reason, status, source, done_at
       from cancel_requests where status = 'open' order by created_at asc)
    union all
    (select id, created_at, email, stripe_subscription_id, stripe_customer_id, subscription_status, reason, status, source, done_at
       from cancel_requests where status <> 'open' order by created_at desc limit 30)`);
  const openRequests = cancelRequests.filter((r) => r.status === 'open').length;

  // Free leak alerts (lib/leak-alerts.ts). Test rows (reserved domains such as @example.com) are counted apart, never mixed in.
  const [leak] = await q<Row>(`
    select
      count(*) filter (where not is_test) as total,
      count(*) filter (where not is_test and unsubscribed_at is null) as active,
      count(*) filter (where not is_test and unsubscribed_at is not null) as unsubscribed,
      count(*) filter (where not is_test and last_alert_at is not null) as alerted,
      count(*) filter (where is_test) as test,
      (select count(*) from events where created_at > ${since} and name = 'alert_optin_view') as views,
      (select count(*) from events where created_at > ${since} and name = 'alert_optin_submit') as submits
    from leak_alert_optins`);
  const leakRecent = await q<Row>(`select email, consent_at, source, unsubscribed_at from leak_alert_optins where not is_test order by consent_at desc limit 10`);

  // The DIY Removal Pack ($9.99 once, lib/config.ts → REMOVAL_PACK). All-time and in the window; revenue is net of refunds.
  const [pack] = await q<Row>(`
    select
      count(*) filter (where refunded_at is null) as total,
      coalesce(sum(amount) filter (where refunded_at is null), 0) as revenue,
      count(*) filter (where refunded_at is null and created_at > ${since}) as recent_n,
      coalesce(sum(amount) filter (where refunded_at is null and created_at > ${since}), 0) as recent_revenue,
      count(*) filter (where refunded_at is not null) as refunded
    from purchases where kind = 'upsell' and status = 'paid' and items @> '["removal_pack"]'::jsonb`);
  const packRecent = await q<Row>(`
    select p.created_at, p.scan_id, p.amount, p.currency, p.refunded_at, u.email
      from purchases p left join users u on u.id = p.user_id
     where p.kind = 'upsell' and p.status = 'paid' and p.items @> '["removal_pack"]'::jsonb order by p.created_at desc limit 15`);
  const [packFunnel] = await q<Row>(`
    select
      count(*) filter (where name = 'upsell_view') as views,
      count(*) filter (where name = 'upsell_click') as clicks,
      count(*) filter (where name = 'upsell_skip') as skips,
      count(*) filter (where name = 'upsell_checkout_ready') as ready,
      count(*) filter (where name = 'upsell_paid') as paid
    from events where created_at > ${since} and props->>'kind' = 'removal_pack'`);

  const f = funnel ?? {};
  const steps: [string, number][] = [
    ['Scans started', n(f.scans)],
    ['Scans with results', n(f.with_results)],
    ['Saw teaser', n(f.teaser)],
    ['Opened paywall', n(f.paywall)],
    ['Started checkout', n(f.checkout)],
    ['Paid', n(f.buyers)],
  ];

  const card = 'card p-4';
  const th = 'py-1.5 pr-3 text-left text-[12px] font-semibold text-mute';
  const td = 'py-1.5 pr-3 num text-[13px]';

  return (
    <div className="mx-auto max-w-[860px] py-8 text-ink">
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-medium">Stats</h1>
        <div className="flex gap-2 text-sm">
          {[1, 7, 30].map((d) => (
            <a key={d} href={`/admin?key=${encodeURIComponent(sp.key!)}&days=${d}`} className={`rounded-lg px-2.5 py-1 ${d === days ? 'bg-accent text-accent-ink' : 'bg-surface'}`}>
              {d === 1 ? '24 h' : `${d} d`}
            </a>
          ))}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <div className={card}><p className="text-xs text-mute">Revenue (net)</p><p className="num text-2xl font-medium">{money(n(f.revenue))}</p></div>
        <div className={card}><p className="text-xs text-mute">Active MRR ≈</p><p className="num text-2xl font-medium">{money(mrr)}</p></div>
        <div className={card}><p className="text-xs text-mute">Revenue / scan</p><p className="num text-2xl font-medium">{n(f.scans) ? money(Math.round(n(f.revenue) / n(f.scans))) : '–'}</p></div>
        <div className={card}><p className="text-xs text-mute">Upsell revenue</p><p className="num text-2xl font-medium">{money(n(f.upsell_revenue))}</p></div>
      </div>

      <section id="removal-pack" className={`${card} mt-3 scroll-mt-4`}>
        <h2 className="font-medium">Removal Pack</h2>
        <p className="mt-0.5 text-xs text-mute">One-time {money(PRICES.removal_pack)}, DIY. Counted in revenue above (net of refunds).</p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div><p className="text-xs text-mute">Purchases (all time)</p><p className="num text-xl font-medium">{n(pack?.total)}</p></div>
          <div><p className="text-xs text-mute">Revenue (all time)</p><p className="num text-xl font-medium">{money(n(pack?.revenue))}</p></div>
          <div><p className="text-xs text-mute">Purchases ({days} d)</p><p className="num text-xl font-medium">{n(pack?.recent_n)}</p></div>
          <div><p className="text-xs text-mute">Revenue ({days} d)</p><p className="num text-xl font-medium">{money(n(pack?.recent_revenue))}</p></div>
        </div>
        <p className="mt-3 text-xs text-mute">
          Offer ({days} d): {n(packFunnel?.views)} views · {n(packFunnel?.clicks)} clicks · {n(packFunnel?.skips)} skips · {n(packFunnel?.ready)} checkout ready · {n(packFunnel?.paid)} paid
          {n(pack?.refunded) > 0 && <> · {n(pack?.refunded)} refunded</>}
        </p>
        {packRecent.length > 0 && (
          <table className="mt-3 w-full">
            <thead><tr><th className={th}>Date</th><th className={th}>Email</th><th className={th}>Scan</th><th className={th}>Amount</th></tr></thead>
            <tbody>
              {packRecent.map((r) => (
                <tr key={`${r.scan_id}-${r.created_at}`} className="border-t border-line">
                  <td className={td}>{new Date(String(r.created_at)).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</td>
                  <td className={`${td} [overflow-wrap:anywhere]`}>{r.email ?? '–'}</td>
                  <td className={td}>{r.scan_id ?? '–'}</td>
                  <td className={td}>{money(n(r.amount), String(r.currency ?? CURRENCY))}{r.refunded_at ? ' (refunded)' : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section id="cancel-requests" className={`${card} mt-3 scroll-mt-4`}>
        <h2 className="font-medium">
          Cancellation requests · <span className={openRequests ? 'text-danger-ink' : 'text-mute'}>{openRequests} open</span>
        </h2>
        <p className="mt-1 text-[12px] text-mute">Cancel the subscription by hand in Stripe within 2 business days, then mark the request done. Marking done does not touch Stripe.</p>
        {cancelRequests.length === 0 ? (
          <p className="mt-2 text-[13px] text-mute">No requests yet.</p>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead>
                <tr><th className={th}>Received</th><th className={th}>Email</th><th className={th}>Subscription</th><th className={th}>Customer</th><th className={th}>Reason</th><th className={th}>Status</th><th className={th}></th></tr>
              </thead>
              <tbody>
                {cancelRequests.map((r) => (
                  <tr key={String(r.id)} className={`border-t border-line align-top ${r.status === 'open' ? '' : 'text-mute'}`}>
                    <td className={td}>
                      {new Date(String(r.created_at)).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })} UTC
                      <span className="block text-[11px] text-mute">{r.source ?? ''}</span>
                    </td>
                    <td className={`${td} [overflow-wrap:anywhere]`}>{r.email}</td>
                    <td className={td}>
                      {r.stripe_subscription_id ?? <span className="text-warn-ink">no match — check Stripe by email</span>}
                      {r.subscription_status && <span className="block text-[11px] text-mute">{r.subscription_status}</span>}
                    </td>
                    <td className={td}>{r.stripe_customer_id ?? '—'}</td>
                    <td className={`${td} max-w-[220px] whitespace-pre-wrap [overflow-wrap:anywhere]`}>{r.reason ?? '—'}</td>
                    <td className={`${td} ${r.status === 'open' ? 'text-danger-ink' : ''}`}>
                      {r.status}
                      {r.done_at && <span className="block text-[11px] text-mute">{new Date(String(r.done_at)).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' })}</span>}
                    </td>
                    <td className={td}>
                      {r.status === 'open' && (
                        <form method="post" action="/api/admin/cancel-requests">
                          <input type="hidden" name="key" value={sp.key} />
                          <input type="hidden" name="id" value={String(r.id)} />
                          <button type="submit" className="whitespace-nowrap rounded-lg bg-surface-3 px-2.5 py-1 text-[12px] text-ink hover:bg-surface-2">Mark done</button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section id="leak-alerts" className={`${card} mt-3 scroll-mt-4`}>
        <h2 className="font-medium">Leak alerts</h2>
        <p className="mt-1 text-[12px] text-mute">
          Free weekly breach check from the results page. Form seen {n(leak?.views)} · signed up {n(leak?.submits)} ({days === 1 ? '24 h' : `${days} days`}).
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(
            [
              ['Active', leak?.active],
              ['Total', leak?.total],
              ['Unsubscribed', leak?.unsubscribed],
              ['Got an alert', leak?.alerted],
            ] as const
          ).map(([label, v]) => (
            <div key={label}>
              <p className="text-xs text-mute">{label}</p>
              <p className="num text-xl font-medium">{n(v)}</p>
            </div>
          ))}
        </div>
        <p className="mt-1 text-[11px] text-mute">Test sign-ups (reserved domains, not counted above): {n(leak?.test)}</p>
        {leakRecent.length === 0 ? (
          <p className="mt-2 text-[13px] text-mute">No sign-ups yet.</p>
        ) : (
          <table className="mt-2 w-full">
            <thead><tr><th className={th}>Signed up</th><th className={th}>Email</th><th className={th}>Source</th></tr></thead>
            <tbody>
              {leakRecent.map((r) => (
                <tr key={String(r.email)} className={`border-t border-line align-top ${r.unsubscribed_at ? 'text-mute' : ''}`}>
                  <td className={td}>{new Date(String(r.consent_at)).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })} UTC</td>
                  <td className={`${td} [overflow-wrap:anywhere]`}>{r.email}{r.unsubscribed_at && <span className="block text-[11px]">unsubscribed</span>}</td>
                  <td className={td}>{r.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className={`${card} mt-3`}>
        <h2 className="font-medium">Funnel ({days === 1 ? '24 h' : `${days} days`})</h2>
        <table className="mt-2 w-full">
          <tbody>
            {steps.map(([label, v], i) => (
              <tr key={label} className="border-t border-line first:border-0">
                <td className={td}>{label}</td>
                <td className={`${td} text-right font-medium`}>{v}</td>
                <td className={`${td} text-right text-mute`}>{i ? pct(v, steps[i - 1][1]) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-[12px] text-mute">
          Scan → paid: <b className="text-ink">{pct(n(f.buyers), n(f.scans))}</b> · emails captured {n(f.emails)} · exit offers shown {n(f.exit_offers)} · refunds {n(f.refunds)} · name-mismatch refunds {n(f.name_mismatch)} ·{' '}
          <b className={n(f.disputes) > 0 ? 'text-danger-ink' : 'text-ink'}>disputes {n(f.disputes)}</b> (keep under 0.5% of payments)
        </p>
      </section>

      <section className={`${card} mt-3`}>
        <h2 className="font-medium">By ad angle (?hook=)</h2>
        <table className="mt-2 w-full">
          <thead><tr><th className={th}>Hook</th><th className={th}>Scans</th><th className={th}>Paid</th><th className={th}>Conv.</th><th className={th}>Revenue</th></tr></thead>
          <tbody>
            {byHook.map((r) => (
              <tr key={String(r.hook)} className="border-t border-line">
                <td className={td}>{r.hook}</td><td className={td}>{n(r.scans)}</td><td className={td}>{n(r.buyers)}</td>
                <td className={td}>{pct(n(r.buyers), n(r.scans))}</td><td className={td}>{money(n(r.revenue))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className={`${card} mt-3`}>
        <h2 className="font-medium">A/B variants</h2>
        <table className="mt-2 w-full">
          <thead><tr><th className={th}>Flag</th><th className={th}>Variant</th><th className={th}>Paywall</th><th className={th}>Paid</th><th className={th}>Conv.</th></tr></thead>
          <tbody>
            {byVariant.map((r) => (
              <tr key={`${r.flag}-${r.variant}`} className="border-t border-line">
                <td className={td}>{r.flag}</td><td className={td}>{r.variant}</td><td className={td}>{n(r.paywall)}</td><td className={td}>{n(r.buyers)}</td>
                <td className={td}>{pct(n(r.buyers), n(r.paywall))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className={`${card} mt-3`}>
        <h2 className="font-medium">Subscriptions</h2>
        <table className="mt-2 w-full">
          <thead><tr><th className={th}>Plan</th><th className={th}>Active</th><th className={th}>Cancelling</th></tr></thead>
          <tbody>
            {subs.map((s) => (
              <tr key={String(s.sku)} className="border-t border-line"><td className={td}>{s.sku}</td><td className={td}>{n(s.n)}</td><td className={td}>{n(s.cancelling)}</td></tr>
            ))}
          </tbody>
        </table>
        <h3 className="mt-3 text-sm font-medium">What people bought</h3>
        <table className="mt-1 w-full">
          <tbody>
            {plans.map((r) => (
              <tr key={String(r.items)} className="border-t border-line"><td className={td}>{String(r.items).replace(/[\[\]"]/g, '')}</td><td className={td}>{n(r.n)}×</td><td className={td}>{money(n(r.amount))}</td></tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className={`${card} mt-3`}>
        <h2 className="font-medium">Latest payments</h2>
        <table className="mt-2 w-full">
          <tbody>
            {recent.map((r, i) => (
              <tr key={i} className="border-t border-line">
                <td className={td}>{new Date(String(r.created_at)).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                <td className={td}>{String(r.items).replace(/[\[\]"]/g, '')}</td>
                <td className={td}>{money(n(r.amount), CURRENCY)}</td>
                <td className={`${td} ${r.status === 'paid' && !r.refunded_at ? 'text-positive' : 'text-mute'}`}>{r.refunded_at ? 'refunded' : r.status}</td>
                <td className={`${td} text-mute`}>{r.hook ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
