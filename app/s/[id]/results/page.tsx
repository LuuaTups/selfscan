import { redirect } from 'next/navigation';
import { preconnect } from 'react-dom';
import { q1 } from '@/lib/db';
import { getCandidates, getEntitlement, loadScan, unlocksThisWeek } from '@/lib/scans';
import { expiresAt } from '@/lib/expiry';
import { exposureScore } from '@/lib/scoring';
import { scanOutcome } from '@/lib/outcome';
import { FOCUS, focusOf, type Kind } from '@/lib/intents';
import { ScoreFigure } from '@/components/ScoreGauge';
import { addressClues } from '@/lib/handles';
import { buildTeaser, caseNumber, lock, removalPlan } from '@/lib/view';
import { getFlags } from '@/lib/flags';
import { CONCERNS, DATA_RETENTION_DAYS, isConcern, PAYWALL_HEADLINES, REFUND_DAYS, THRESHOLDS, YEARLY, YEARLY_PRICE } from '@/lib/config';
import { aiEnabled } from '@/lib/ai';
import { paymentsAllowed, getSearchProvider } from '@/lib/search';
import { statementDescriptor, stripeConfigured } from '@/lib/stripe';
import { TrackView, MockBadge } from '@/components/ui';
import { TrackAdEvent } from '@/components/Ads';
import { TrackBehavior } from '@/components/AnalyticsTracker';
import { ArchiveSweep, BlurredMediaPreview } from '@/components/BlurredMediaPreview';
import { Faq } from '@/components/Faq';
import { Footer } from '@/components/Footer';
import { IconAlert } from '@/components/icons';
import { PaywallController } from './Paywall';
import { HeroUnlock, StickyUnlock } from './StickyUnlock';
import { StakeCards } from './StakeCards';
import { breakdown, hero, riskBadge, stakeCards, stats } from './summary';
import { ExitIntent } from './ExitIntent';
import { Dossier } from './Dossier';
import { Directories } from './Directories';
import { ScoreSimulator } from './ScoreSimulator';
import { isEmail } from '@/lib/target';
import Link from 'next/link';

const INK = { danger: 'text-danger', warn: 'text-warn-ink', silver: 'text-ink' } as const;

export default async function Results({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const loaded = await loadScan(id);
  const { user, visitorId } = loaded;
  if (loaded.scan.status !== 'done') redirect(`/s/${id}/scan`);
  const candidates = await getCandidates(id);
  // The same counts the scanning screen ended on.
  const { scan, findings, directories, images, counts: t } = await scanOutcome(loaded.scan);

  const [ent, sources] = await Promise.all([
    getEntitlement(scan, user),
    q1<{ n: string; leaks: boolean | null }>(`select count(*)::text as n, bool_or(source_id = 'xposedornot' and status = 'done') as leaks from scan_sources where scan_id = $1`, [id]),
  ]);
  if (ent.level === 'full') redirect(`/s/${id}/report`);

  // Stripe.js itself starts loading with the Paywall bundle; open its connections while that downloads.
  preconnect('https://js.stripe.com');
  preconnect('https://m.stripe.network');

  const score = exposureScore([...findings, ...directories]);
  const unlocks = await unlocksThisWeek();
  const why = isConcern(scan.concern) ? scan.concern : null;
  const concern = why ? CONCERNS[why] : null;
  // An ad that asked one specific question gets it answered first, whatever else they told us.
  const focus = focusOf(scan.intent);
  const total = t.found;
  // Too few surface hits for a "reveal all": the offer is the deep scan, which runs right after the payment (lib/scanjob.ts → deepScan).
  const low = total < THRESHOLDS.fullDossierMin;
  const plan = low ? null : removalPlan([...findings, ...directories]); // one or two hits are no wipe list
  const order: Kind[] = focus ? FOCUS[focus].order : ['breach', ...(concern?.order ?? CONCERNS.curious.order)];
  const lead = focus ? FOCUS[focus].lead : undefined;
  const teaser = buildTeaser(findings, concern?.order, directories.length, order, lead);
  // These rows, "and N more" and the hidden one add up to the number on the button.
  const sealed = [...(teaser.half ? [teaser.half] : []), ...(teaser.full ? [lock(teaser.full)] : []), ...teaser.locked];
  const caseId = caseNumber(id);
  const badge = riskBadge(score, t);
  const figures = stats(t, Number(sources?.n ?? 0));
  const top = hero(t, why, focus, !!sources?.leaks);
  // What the address gives away by itself: true whatever the search finds.
  const clues = low && isEmail(scan.name) ? addressClues(scan.name) : [];

  const flags = getFlags(visitorId, sp.ff);
  const expiry = new Date(scan.expires_at ?? expiresAt(scan.created_at)).toISOString();
  const canPay = paymentsAllowed() && stripeConfigured();

  return (
    <div className="pb-cta">
      {getSearchProvider().isMock && <MockBadge />}
      <TrackView screen="results" scanId={id} props={{ findings: total, directories: t.directories, score, concern: scan.concern ?? 'none', intent: scan.intent ?? 'none' }} />
      <TrackBehavior event="results_viewed" metadata={{ scanId: id, findings_count: total, breaches_count: t.breaches, directories_count: t.directories, image_count: images.length, score, intent: scan.intent ?? null }} />
      <TrackAdEvent name="ViewContent" scanId={id} value={YEARLY.amount} currency={YEARLY.currency} />

      <StickyUnlock scanId={id} />
      <ExitIntent scanId={id} expiresAt={expiry} />

      <div>
        <div className="flex min-h-8 items-center justify-between gap-2 pt-2.5 md:pt-8">
          <p className="num min-w-0 truncate text-[12px] text-mute">
            <span className="max-sm:hidden">{caseId} · </span>
            <span className="text-silver">{scan.name}</span>
          </p>
          {candidates.length > 1 && (
            <Link href={`/s/${id}/pick`} className="shrink-0 whitespace-nowrap py-1.5 pl-2 text-[12px] text-mute underline underline-offset-2 hover:text-ink">
              Switch profile
            </Link>
          )}
        </div>

        {ent.mismatchRefund && (
          <div className="mt-3 flex gap-3 rounded-2xl border border-warn/50 bg-warn/10 p-4 text-sm leading-relaxed">
            <IconAlert size={18} className="mt-0.5 shrink-0 text-warn-ink" />
            <span>Your earlier payment was refunded in full because the name on the card was different. That no longer matters: any card or wallet unlocks this report.</span>
          </div>
        )}

        <header className="pt-3 md:pt-6">
          <p className={`flex items-center gap-2.5 text-[12px] font-semibold uppercase leading-none tracking-[0.1em] ${INK[badge.tone === 'danger' ? 'danger' : 'warn']}`}>
            <span className="h-2 w-2 bg-current" aria-hidden /> {badge.label}
          </p>
          {/* Real counts of this scan, before a word of copy */}
          <ul className="figures mt-4 md:mt-5" style={{ ['--cols' as string]: figures.length }}>
            <li>
              <ScoreFigure score={score} />
            </li>
            {figures.map((x) => (
              <li key={x.label}>
                <span className={`figure ${INK[x.tone]}`}>{x.n}{x.plus && '+'}</span>
                <span className="figure-label">{x.label}</span>
              </li>
            ))}
          </ul>
          <ScoreSimulator plan={plan} className="border-b border-line-strong py-5 md:py-7" />
          <div className="mt-6 grid gap-x-16 gap-y-5 md:mt-9 lg:grid-cols-[1.25fr_1fr] lg:items-end">
            <div>
              <h1 className="text-[28px] font-semibold leading-[1.08] tracking-[-.035em] sm:text-[40px] lg:text-[46px]">{top.title}</h1>
              <p className="mt-3 max-w-[54ch] text-[15px] leading-snug text-mute sm:text-[17px]">{top.line}</p>
            </div>
            <div>
              <HeroUnlock scanId={id} label="Unlock full report" />
              <p className="mt-2 text-center text-[12px] leading-snug text-mute">{breakdown(t)}</p>
              {t.sure < THRESHOLDS.refundBelowFindings && (
                <p className="mt-3 rounded-xl border border-positive/30 bg-positive/[.08] px-3 py-2.5 text-[14px] leading-snug text-silver">
                  <b className="font-medium text-positive-ink">Fewer than {THRESHOLDS.refundBelowFindings} confirmed findings in your full report? Refunded automatically.</b> You keep the report. There is a {REFUND_DAYS}-day 1-tap refund as well.
                </p>
              )}
            </div>
          </div>
        </header>
      </div>

      <BlurredMediaPreview scanId={id} images={images} className="mt-14 md:mt-24" />

      <section aria-label="What is exposed" className="mt-12 grid grid-cols-1 md:mt-20">
        <StakeCards scanId={id} items={stakeCards(findings, order, why, teaser.hidden?.id)} />
        {(images.length === 0 || low) && <ArchiveSweep scanId={id} />}
      </section>

      {/* What the lock is on: a real count, with what it is made of next to it */}
      {teaser.compiledCount > 0 && (
        <div className="mt-14 border-t border-line-strong pt-5 md:mt-24 md:pt-7">
          <p className="flex flex-wrap items-end gap-x-3 gap-y-2">
            <span className="figure text-ink">{teaser.compiledCount}</span>
            <span className="text-[20px] font-medium leading-none tracking-tight text-silver md:text-[26px]">{teaser.compiledCount === 1 ? 'record' : 'records'} compiled</span>
          </p>
          <p className="mt-3 text-[13px] leading-snug text-mute">{breakdown(t)}</p>
        </div>
      )}

      {sealed.length > 0 && (
        <div className="mt-10 md:mt-14">
          <Dossier
            scanId={id}
            id="dossier-title"
            items={sealed}
            more={teaser.more}
            hidden={teaser.hidden && { possible: teaser.hidden.possible }}
            order={order}
            lead={lead}
            title={focus ? FOCUS[focus].dossier : (concern?.dossier ?? 'Publicly indexed right now')}
            sub={`${total} result${total === 1 ? '' : 's'}, sealed. Tap any card to unlock it.`}
          />
        </div>
      )}

      {directories.length > 0 && (
        <div className="mt-14 md:mt-24">
          <Directories scanId={id} items={directories.map(lock)} />
        </div>
      )}

      {clues.length > 0 && (
        <section aria-labelledby="clues-title" className="mt-12 md:mt-16">
          <h2 id="clues-title" className="section-title">What your address gives away</h2>
          <ul className="mt-6 grid md:grid-cols-2 md:gap-x-14">
            {clues.map((c) => (
              <li key={c.fact} className="border-t border-line py-5">
                <p className="text-[17px] font-medium leading-snug tracking-tight [overflow-wrap:anywhere]">{c.fact}</p>
                <p className="mt-1.5 text-[14px] leading-relaxed text-mute">{c.why}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-14 md:mt-24">
        <PaywallController
          scanId={id}
          name={scan.name}
          headline={focus ? FOCUS[focus].paywall : concern ? concern.paywall : PAYWALL_HEADLINES[flags.paywallHeadline]}
          total={total}
          breaches={t.breaches}
          images={images.length}
          directories={t.directories}
          low={low}
          recordCount={teaser.compiledCount}
          score={score}
          plan={plan && { now: plan.now, after: plan.after }}
          confirmed={t.sure}
          autoRefundBelow={THRESHOLDS.refundBelowFindings}
          refundDays={REFUND_DAYS}
          descriptor={statementDescriptor()}
          canPay={canPay}
          payBlockedReason={!stripeConfigured() ? 'Add your Stripe keys to .env.local to take payments.' : 'Live payments are blocked while search runs on mock data.'}
          email={scan.contact_email ?? (isEmail(scan.name) ? scan.name : null)}
          unlocksThisWeek={unlocks}
          expiresAt={expiry}
          deepReadOffer={aiEnabled()}
          openOnLoad={sp.pay === '1' || sp.from === 'email'}
        />
      </div>

      <section className="hairline-t mt-14 grid gap-x-16 gap-y-5 pt-9 md:mt-20 md:pt-12 lg:grid-cols-[1fr_1.6fr]">
        <h2 className="section-title">Before you decide</h2>
        <Faq
          items={[
            ['What is the Deep Archive & Image Scan?', `A second search that starts right after you pay and usually takes under a minute. It asks the Wayback Machine for saved copies and searches forums, pastes, image hosts and public records at full depth. Everything it finds opens in your report. It can also find little or nothing: if your complete report has fewer than ${THRESHOLDS.refundBelowFindings} findings (results matched on a similar name or username alone, and people-search sites without a match, don’t count), your payment is refunded automatically and you keep the report.`],
            ['Who can see my dossier?', `Only you, on this browser or through a link sent to your own email. ${isEmail(scan.name) ? 'Only unlock a report for an email address that is yours.' : 'Only unlock a report about yourself.'} Your search is deleted after ${DATA_RETENTION_DAYS} days unless you keep a plan.`],
            ...(t.possible ? [[`How were these ${total} results matched?`, `${t.sure} on your exact email, username or full name. The other ${t.possible} on a similar username or name, so some of those can belong to someone else. The report marks them, and they count for half in your score.`] as [string, string]] : []),
            ['What does the exposure score mean?', `It goes up with every result: most for a breach that included passwords, then people-search listings, old accounts, pages and profiles. A possible match counts half. A people-search site we matched nothing on adds one point of weight, so a score near 20 means we found no trace of you, only sites worth checking.`],
            ...(t.breaches ? [['Where do the breach records come from?', 'From XposedOrNot (xposedornot.com), a public index of known data breaches. We only learn that your address is in one and what kind of data it held. We never see or show a password.'] as [string, string]] : []),
            ['What will I be charged?', `${YEARLY_PRICE} (basically free). You pay it today, and it renews yearly at the same ${YEARLY_PRICE} until you cancel. The renewal date is printed under the pay button. Your card statement shows ${statementDescriptor()}. Your plan and renewal date are always visible on your account page, where you can cancel anytime or request a 1-tap refund within ${REFUND_DAYS} days.`],
            ['How do I cancel or get a refund?', `On your account page. Cancelling takes 2 clicks, and you keep access until the end of the period you paid for. Within ${REFUND_DAYS} days of your first payment you can also refund yourself in full there.`],
            ['What if I want something gone?', 'Every finding comes with its removal link and steps. You send each request yourself; most take about 5 minutes. Sites usually drop a listing within days to a few weeks. Data brokers sometimes list people again, so your plan runs the scan again every month and emails you if something new shows up.'],
            ['Will I see addresses or phone numbers?', 'No. We show where you are listed and what that kind of page usually holds, never the contact details themselves.'],
          ]}
        />
      </section>

      <Footer />
    </div>
  );
}
