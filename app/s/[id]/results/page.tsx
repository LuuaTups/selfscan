import { redirect } from 'next/navigation';
import { preconnect } from 'react-dom';
import { q1 } from '@/lib/db';
import { getCandidates, getEntitlement, loadScan, unlocksThisWeek } from '@/lib/scans';
import { expiresAt } from '@/lib/expiry';
import { exposureScore, severity } from '@/lib/scoring';
import { shareRows } from '@/lib/score-shares';
import { scanOutcome } from '@/lib/outcome';
import { FOCUS, focusOf, type Kind } from '@/lib/intents';
import { ScoreFigure } from '@/components/ScoreGauge';
import { addressClues } from '@/lib/handles';
import { buildTeaser, caseNumber, lock, removalPlan } from '@/lib/view';
import { getFlags } from '@/lib/flags';
import { CONCERNS, DATA_RETENTION_DAYS, isConcern, PAYWALL_HEADLINES, SUPPORT_EMAIL, THRESHOLDS, YEARLY, YEARLY_PRICE } from '@/lib/config';
import { PRICE_LINE } from '@/lib/consent';
import { aiEnabled } from '@/lib/ai';
import { paymentsAllowed, getSearchProvider } from '@/lib/search';
import { statementDescriptor, stripeConfigured } from '@/lib/stripe';
import { TrackView, MockBadge } from '@/components/ui';
import { TrackAdEvent } from '@/components/Ads';
import { AbVariant, TrackBehavior } from '@/components/AnalyticsTracker';
import { BlurredMediaPreview } from '@/components/BlurredMediaPreview';
import { Faq } from '@/components/Faq';
import { Footer } from '@/components/Footer';
import { IconAlert } from '@/components/icons';
import { PaywallController } from './Paywall';
import { HeroUnlock, StickyUnlock } from './StickyUnlock';
import { StakeCards } from './StakeCards';
import { breakdown, hero, matchedParts, partsLine, riskBadge, stakeCards, stats, unlockLabel } from './summary';
import { ExitIntent } from './ExitIntent';
import { Dossier } from './Dossier';
import { DeepArchive } from './DeepArchive';
import { Directories } from './Directories';
import { ScoreSimulator } from './ScoreSimulator';
import { LeakAlertsOptIn } from './LeakAlertsOptIn';
import { ScoreShare } from './ScoreShare';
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
  const flags = getFlags(visitorId, sp.ff);
  // conv_copy_v1: 'curiosity' names this scan's real matched kinds and counts in the headline and the unlock buttons.
  const variant = flags.conv_copy_v1;
  const top = hero(t, why, focus, !!sources?.leaks, scan.intent ?? null, variant);
  const parts = matchedParts(t);
  const heroCta = unlockLabel(t, variant);
  const stickySummary = variant === 'curiosity' && parts.length ? partsLine(parts, 2) : total > 0 ? `${total} ${total === 1 ? 'result' : 'results'} matched` : 'Deep Archive & Image Scan';
  // What the address gives away by itself: true whatever the search finds.
  const clues = low && isEmail(scan.name) ? addressClues(scan.name) : [];

  const expiry = new Date(scan.expires_at ?? expiresAt(scan.created_at)).toISOString();
  const openedOn = new Date(scan.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const canPay = paymentsAllowed() && stripeConfigured();

  return (
    <div className="pb-cta">
      {getSearchProvider().isMock && <MockBadge />}
      <TrackView screen="results" scanId={id} props={{ findings: total, directories: t.directories, score, concern: scan.concern ?? 'none', intent: scan.intent ?? 'none' }} />
      <AbVariant value={variant} />
      <TrackBehavior event="results_viewed" metadata={{ scanId: id, findings_count: total, breaches_count: t.breaches, directories_count: t.directories, image_count: images.length, score, intent: scan.intent ?? null, ab_variant: variant }} />
      <TrackAdEvent name="ViewContent" scanId={id} value={YEARLY.amount} currency={YEARLY.currency} />

      <StickyUnlock scanId={id} summary={stickySummary} cta={variant === 'curiosity' && parts.length ? 'Reveal all' : 'Unlock'} />
      <ExitIntent scanId={id} expiresAt={expiry} />

      <div>
        <div className="flex min-h-8 items-center justify-between gap-4 border-b border-line pb-2 pt-2.5 md:pb-2.5 md:pt-8">
          <p className="num min-w-0 truncate text-[12.5px] text-mute">
            {caseId}<span className="max-sm:hidden"> · opened {openedOn}</span> · <span className="text-silver">{scan.name}</span>
          </p>
          {candidates.length > 1 && (
            <Link href={`/s/${id}/pick`} className="shrink-0 whitespace-nowrap py-1.5 pl-2 text-[13px] text-mute underline underline-offset-2 hover:text-ink">
              Switch profile
            </Link>
          )}
        </div>

        {ent.mismatchRefund && (
          <div className="flex gap-3 border-b border-line py-4 text-[14px] leading-relaxed text-silver">
            <IconAlert size={18} className="mt-0.5 shrink-0 text-warn-ink" />
            <span>Your earlier payment was refunded in full because the name on the card was different. That no longer matters: any card or wallet unlocks this report.</span>
          </div>
        )}

        {/* Phone (390×844): score, the real counts, the headline and the unlock button all on the first screen. */}
        <header className="pt-4 md:pt-14">
          <div className="grid gap-x-16 gap-y-4 md:gap-y-7 lg:grid-cols-[1.25fr_1fr] lg:items-end">
            <ScoreFigure compact score={score} status={<span className={INK[badge.tone === 'danger' ? 'danger' : 'warn']}>{badge.label}.</span>} />
            {/* Real counts of this scan, before a word of copy: two columns on a phone, a ledger from tablet up */}
            <ul className="grid grid-cols-2 gap-x-5 sm:block sm:border-b sm:border-line">
              {figures.map((x) => (
                <li key={x.label} className="flex flex-col-reverse justify-end border-t border-line pb-1.5 pt-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4 sm:pb-[10px] sm:pt-[11px]">
                  <span className="mt-1 text-[13px] leading-snug text-silver first-letter:uppercase sm:mt-0 sm:text-[17px]">{x.label}</span>
                  <span className={`numeral text-[30px] sm:text-[42px] ${INK[x.tone]}`}>{x.n}{x.plus && '+'}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="mt-5 grid gap-x-16 gap-y-4 md:mt-12 md:gap-y-6 lg:grid-cols-[1.25fr_1fr] lg:items-end">
            <div>
              <h1 className="display text-[29px] leading-[1.08] sm:text-[54px] lg:text-[64px]">{top.title}</h1>
              <p className="mt-2.5 max-w-[54ch] text-[15px] leading-[1.45] text-mute max-md:line-clamp-3 sm:text-[17px] md:mt-4">{top.line}</p>
            </div>
            <div>
              <HeroUnlock scanId={id} label={heroCta} />
              <p className="mt-1.5 text-[13px] leading-snug text-mute">{breakdown(t)}</p>
            </div>
          </div>
          <ScoreSimulator plan={plan} wide className="mt-8 border-y border-line py-7 md:mt-12 md:py-8" />
        </header>
      </div>

      {/* What the paid deep scan searches, right under the first button: real areas, all locked */}
      <DeepArchive scanId={id} found={total} sources={Number(sources?.n ?? 0)} brokers={t.directories} className="mt-10 md:mt-16" />

      <BlurredMediaPreview scanId={id} images={images} className="mt-14 md:mt-24" />

      <section aria-label="What is exposed" className="mt-14 border-b border-line md:mt-24">
        <StakeCards scanId={id} items={stakeCards(findings, order, why, teaser.hidden?.id)} />
      </section>

      {/* What the lock is on: a real count, with what it is made of next to it */}
      {teaser.compiledCount > 0 && (
        <div className="mt-16 md:mt-28">
          <p className="flex items-end gap-x-4">
            <span className="numeral text-[104px] sm:text-[148px]">{teaser.compiledCount}</span>
            <span className="font-display text-[29px] leading-none text-silver sm:text-[40px]">{teaser.compiledCount === 1 ? 'record' : 'records'} compiled</span>
          </p>
          <p className="mt-5 text-[14px] leading-snug text-mute">{breakdown(t)}</p>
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
            sub={`${total} result${total === 1 ? '' : 's'}, sealed. Tap any row to unlock it.`}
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
                <p className="font-display text-[24px] leading-tight [overflow-wrap:anywhere]">{c.fact}</p>
                <p className="mt-1.5 text-[14px] leading-relaxed text-mute">{c.why}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Three short answers right above the checkout, collapsed: only terms the checkout itself states (lib/consent.ts, Paywall.tsx, /cancel). */}
      <section aria-labelledby="unlock-faq" className="mt-14 md:mt-24">
        <h2 id="unlock-faq" className="mb-2 text-[13px] leading-snug text-mute">Before you unlock</h2>
        <Faq
          compact
          items={[
            ['What do I get when I unlock?', 'Your full report: every finding unsealed, with the exact link, and removal links and steps for each one. The Deep Archive & Image Scan runs right after you pay and adds what it finds.'],
            ['What does it cost?', `${PRICE_LINE}. The renewal date is printed under the pay button.`],
            [
              'How do I cancel?',
              <>
                Send a cancel request with the email you subscribed with, from your account page or{' '}
                <Link href="/cancel" className="link">/cancel</Link>. Your subscription is cancelled within 2 business days, and there are no further charges after that.
              </>,
            ],
          ]}
        />
      </section>

      <div className="mt-8 md:mt-12">
        <PaywallController
          scanId={id}
          name={scan.name}
          headline={variant === 'curiosity' && parts.length ? `Reveal ${partsLine(parts)}` : focus ? FOCUS[focus].paywall : concern ? concern.paywall : PAYWALL_HEADLINES[flags.paywallHeadline]}
          abVariant={variant}
          total={total}
          breaches={t.breaches}
          images={images.length}
          directories={t.directories}
          low={low}
          recordCount={teaser.compiledCount}
          score={score}
          plan={plan && { now: plan.now, after: plan.after }}
          descriptor={statementDescriptor()}
          canPay={canPay}
          payBlockedReason={!stripeConfigured() ? 'Add your Stripe keys to .env.local to take payments.' : 'Live payments are blocked while search runs on mock data.'}
          email={scan.contact_email ?? (isEmail(scan.name) ? scan.name : null)}
          unlocksThisWeek={unlocks}
          expiresAt={expiry}
          deepReadOffer={aiEnabled()}
          supportEmail={SUPPORT_EMAIL}
          openOnLoad={sp.pay === '1' || sp.from === 'email'}
        />
      </div>

      {/* A free second option, below the checkout and never above it. Prefilled only when the scan was of an email address. */}
      <LeakAlertsOptIn scanId={id} defaultEmail={isEmail(scan.name) ? scan.name : null} className="mt-14 md:mt-20" />

      {/* Quieter still: the score and counts only, as a public link. Last of the secondary blocks, so it never competes with the unlock. */}
      <ScoreShare scanId={id} score={score} severity={severity(score)} rows={shareRows(t)} className="mt-14 md:mt-20" />

      <section className="hairline-t mt-14 grid gap-x-16 gap-y-5 pt-9 md:mt-20 md:pt-12 lg:grid-cols-[1fr_2fr]">
        <h2 className="section-title">Before you decide</h2>
        <Faq
          items={[
            ['What is the Deep Archive & Image Scan?', `A second search that starts right after you pay and usually takes under a minute. It asks the Wayback Machine for saved copies and searches forums, pastes, image hosts, people-search sites and news at full depth. Everything it finds opens in your report. It can also find little or nothing new.`],
            ['Who can see my dossier?', `Only you, on this browser or through a link sent to your own email. ${isEmail(scan.name) ? 'Only unlock a report for an email address that is yours.' : 'Only unlock a report about yourself.'} Your search is deleted after ${DATA_RETENTION_DAYS} days unless you keep a plan.`],
            ...(t.possible ? [[`How were these ${total} results matched?`, `${t.sure} on your exact email, username or full name. The other ${t.possible} on a similar username or name, so some of those can belong to someone else. The report marks them, and they count for half in your score.`] as [string, string]] : []),
            ['What does the exposure score mean?', `It goes up with every result: most for a breach that included passwords, then people-search listings, old accounts, pages and profiles. A possible match counts half. A people-search site we matched nothing on adds one point of weight, so a score near 20 means we found no trace of you, only sites worth checking.`],
            ...(t.breaches ? [['Where do the breach records come from?', 'From XposedOrNot (xposedornot.com), a public index of known data breaches. We only learn that your address is in one and what kind of data it held. We never see or show a password.'] as [string, string]] : []),
            ['What will I be charged?', `${YEARLY_PRICE} (basically free). You pay it today, and it renews yearly at the same ${YEARLY_PRICE} until you cancel. The renewal date is printed under the pay button. Your card statement shows ${statementDescriptor()}. Your plan and renewal date are always visible on your account page, where you can cancel anytime.`],
            ['How do I cancel?', 'Press “Cancel subscription” on your account page, or go to /cancel. Enter the email you subscribed with and send the request. Your subscription is cancelled within 2 business days, and there are no further charges after that.'],
            ['What if I want something gone?', 'Every finding comes with its removal link and steps. You send each request yourself; most take about 5 minutes. Sites usually drop a listing within days to a few weeks. Data brokers sometimes list people again, so your plan runs the scan again every month and emails you if something new shows up.'],
            ['Will I see addresses or phone numbers?', 'No. We show where you are listed and what that kind of page usually holds, never the contact details themselves.'],
          ]}
        />
      </section>

      <Footer />
    </div>
  );
}
