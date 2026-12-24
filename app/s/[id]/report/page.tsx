import { redirect } from 'next/navigation';
import Link from 'next/link';
import { q, q1 } from '@/lib/db';
import { getEntitlement, getFindings, loadScan, scorePercentile } from '@/lib/scans';
import { settlePurchase } from '@/lib/checkout';
import { aiEnabled, deepRead, type DeepRead } from '@/lib/ai';
import { archetype, confirmed, countByCategory, exposureScore, isBreach, isCoverage, matched, removable } from '@/lib/scoring';
import { BRAND, PRICES, REMOVAL_PACK, SKU_META, money, APP_URL } from '@/lib/config';
import { CATEGORY_LABEL, type Category } from '@/lib/search/types';
import { TrackView } from '@/components/ui';
import { TrackBehavior } from '@/components/AnalyticsTracker';
import { CategoryChips } from '@/components/Findings';
import { ScoreGauge, TierScale } from '@/components/ScoreGauge';
import { Footer } from '@/components/Footer';
import { UnlockReveal } from './UnlockReveal';
import { IconBriefcase, IconHeart, IconAlert, IconTrash } from '@/components/icons';
import { BuyDeepRead } from './UpsellModal';
import { RemovalPackOffer } from './RemovalPackOffer';
import { RemovalPack } from './RemovalPack';
import { loadRemovalPack } from '@/lib/removal-pack-server';
import { ShareSection } from './ShareSection';
import { Unlocking } from './Unlocking';
import { DiscoveredMedia } from './DiscoveredMedia';
import { fixFor } from '@/lib/fixes';
import { caseNumber } from '@/lib/view';
import { getFlags } from '@/lib/flags';

export default async function Report({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  let { scan, user, visitorId } = await loadScan(id);
  if (!user) redirect(`/s/${id}/results`);

  // Right after paying (or back from a 3-D Secure page): make sure the purchase is granted.
  let waiting = false;
  let paidCents: number | null = null;
  // Back from a bank / 3-D Secure page that failed: straight back to the paywall.
  if (sp.redirect_status === 'failed') redirect(`/s/${id}/results?pay=1`);
  if (sp.purchase) {
    const own = await q1<{ status: string; amount: number }>('select status, amount from purchases where id = $1 and user_id = $2', [sp.purchase, user.id]);
    if (own) {
      const r = await settlePurchase(sp.purchase).catch(() => ({ status: 'pending' as const }));
      waiting = r.status === 'pending';
      if (r.status === 'paid') paidCents = own.amount;
      scan = (await loadScan(id)).scan; // settling runs the deep scan, which adds images and changes the score
    }
  }

  const ent = await getEntitlement(scan, user);
  if (ent.level === 'score') {
    // Paid, but Stripe hasn't confirmed it to us yet: keep them here instead of showing the paywall again.
    if (waiting) return <Unlocking />;
    redirect(`/s/${id}/results`);
  }

  const findings = await getFindings(scan);
  const visible = matched(findings).filter((f) => !isBreach(f));
  const counts = countByCategory(visible);
  // Counted here, not read from the scan: scans from before the last scoring change would show two different numbers.
  const score = exposureScore(findings);
  const percentile = await scorePercentile(score);
  const isNew = sp.new === '1';

  let dr: DeepRead | null = null;
  const own = confirmed(findings); // possible matches may describe someone else
  if (ent.deepRead && own.length) {
    if (scan.deep_read) dr = JSON.parse(scan.deep_read);
    else {
      dr = await deepRead(scan.name, own);
      await q('update scans set deep_read = $2 where id = $1', [id, JSON.stringify(dr)]);
    }
  }

  // The post-unlock offer is the one-time DIY Removal Pack (RemovalPackOffer.tsx): a card in the report, never a modal, built only
  // from this scan's real findings. Not offered when there is nothing to remove, or when the payment was just refunded.
  const brokers = removable(findings).length;
  const pack = await loadRemovalPack(scan, user);
  const offerPack = !ent.removalPack && pack.items.length > 0 && !ent.refunded;
  if (isNew && offerPack) await q('update scans set upsell_shown_at = coalesce(upsell_shown_at, now()) where id = $1', [id]);
  const recheck = new Date(pack.recheckDate);
  const packSlot = ent.removalPack ? (
    <RemovalPack
      scanId={id}
      brand={BRAND}
      items={pack.items}
      letters={pack.letters}
      recheckDate={recheck.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
      recheckDue={recheck.getTime() <= Date.now()}
    />
  ) : offerPack ? (
    <RemovalPackOffer scanId={id} items={pack.items.length} brokers={pack.counts.data_broker} price={money(REMOVAL_PACK.amount, REMOVAL_PACK.currency)} fresh={isNew} />
  ) : null;

  const grouped = [
    { label: 'Data breaches with your email', items: findings.filter(isBreach) },
    ...(['broker', 'old_account', 'mention', 'photo', 'social'] as Category[]).map((c) => ({ label: CATEGORY_LABEL[c], items: visible.filter((f) => f.category === c) })),
    { label: 'People-search sites to rule out', items: findings.filter(isCoverage) },
  ]
    .map((g) => ({ ...g, items: g.items.map((f) => ({ ...f, fix: fixFor(f) })) }))
    .filter((g) => g.items.length);
  const fixedIds = (await q<{ id: string }>('select id from findings where scan_id = $1 and fixed_at is not null', [id])).map((r) => r.id);

  return (
    <div className="pb-10">
      <TrackView screen="report" scanId={id} props={{ level: ent.level, isNew }} />
      {/* Back from a 3-D Secure page, or granted after the checkout stopped waiting. Otherwise the checkout has reported it. */}
      {isNew && paidCents !== null && (
        <TrackBehavior event="checkout_completed" once={`paid_${sp.purchase}`} metadata={{ scanId: id, amount_cents: paidCents, purchase_id: sp.purchase, ab_variant: getFlags(visitorId, sp.ff).conv_copy_v1 }} />
      )}

      <div className="flex min-h-9 items-center justify-between gap-3 pt-4 text-[13px] md:pt-7 print:hidden">
        <p className="flex min-w-0 items-center gap-2 text-mute">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-positive" />
          <span className="truncate">{ent.plan ? SKU_META[ent.plan].name : 'Report unlocked'}</span>
        </p>
        <Link href="/account" className="shrink-0 whitespace-nowrap py-1.5 text-silver transition-colors hover:text-white">
          Manage plan
        </Link>
      </div>

      {isNew && user.email && (
        <p className="mt-3 text-[13px] leading-snug text-mute print:hidden">
          To open this report on another device, sign in on your <Link href="/account" className="link">account page</Link> with <span className="text-silver [overflow-wrap:anywhere]">{user.email}</span>.
        </p>
      )}

      {ent.refunded && (
        <div className="card mt-5 p-4 text-sm">
          Your payment was refunded. The report stays unlocked.
        </div>
      )}

      <UnlockReveal scanId={id} caseId={caseNumber(id)} name={scan.name} isNew={isNew} fixedIds={fixedIds} groups={grouped} slot={packSlot}>
        <section className="card p-5 sm:p-6">
          <ScoreGauge score={score} percentile={percentile} tag={archetype(score).label} />
          <div className="mt-5">
            <TierScale score={score} />
          </div>
          {scan.first_impression && <p className="mt-5 border-t border-line pt-4 text-center font-display text-[23px] italic leading-snug text-silver">“{scan.first_impression}”</p>}
          <p className="mt-4 flex items-center justify-center gap-2.5 border-t border-line pt-4 text-[14px] leading-snug text-silver">
            <span className={`h-2 w-2 shrink-0 rounded-full ${ent.pausedUntil ? 'bg-warn' : 'bg-positive'}`} />
            {ent.pausedUntil ? `Plan paused until ${ent.pausedUntil.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}. Your report stays open; re-scans start again after that.` : ent.alertsUntil ? 'Alerts on: we re-check every day and email you when something new appears' : 'Your report refreshes every month'}
          </p>
        </section>

        <CategoryChips counts={counts} />
      </UnlockReveal>

      {!!scan.discovered_images?.length && <DiscoveredMedia images={scan.discovered_images} name={scan.name} />}

      {(dr || aiEnabled()) && (
      <section className={`card mt-12 p-5 sm:p-8 ${dr ? '' : 'print:hidden'}`}>
        <h2 className="section-title">{aiEnabled() ? 'AI deep read' : 'Deep read'}</h2>
        {dr ? (
          <div className="mt-4 grid gap-6 md:grid-cols-3">
            {([['Recruiters', IconBriefcase, dr.recruiters], ['Dates', IconHeart, dr.dates], ['Scammers', IconAlert, dr.scammers]] as const).map(([t, Icon, v]) => (
              <div key={t}>
                <p className="flex items-center gap-2 font-medium"><Icon size={18} className="text-mute" /> {t}</p>
                <p className="mt-1 text-[15px] leading-relaxed text-mute">{v}</p>
              </div>
            ))}
          </div>
        ) : (
          <>
            <p className="mt-2 text-mute">How a recruiter, a date and a scammer would read your results, with one concrete fix for each.</p>
            <BuyDeepRead scanId={id} price={money(PRICES.deep_read)} />
          </>
        )}
      </section>
      )}

      {scan.score != null && (
        <div className="print:hidden">
        <ShareSection
          scanId={id}
          score={score}
          total={matched(findings).length}
          shareUrl={`${APP_URL}/?vs=${score}${user.referral_code ? `&ref=${user.referral_code}` : ''}`}
        />
        </div>
      )}

      {ent.removal && brokers > 0 && (
        <p className="card mt-6 flex gap-3 p-4 text-sm">
          <IconTrash size={18} className="shrink-0 text-mute" /> Removal requests queued for {brokers} data-broker listing{brokers > 1 ? 's' : ''}. We&apos;ll email you as each one is removed.
        </p>
      )}

      <p className="mt-8 text-center text-sm print:hidden">
        <Link href="/account" className="link">Manage account &amp; subscriptions</Link>
      </p>

      <Footer />
    </div>
  );
}
