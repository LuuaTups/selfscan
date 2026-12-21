'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { loadStripe, type StripeElementsOptions } from '@stripe/stripe-js';
import { Elements, ExpressCheckoutElement, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { track } from '@/components/track';
import { Spinner } from '@/components/ui';
import { IconCheck, IconLock, IconShield } from '@/components/icons';
import { planCode, trackBehavior, trackBehaviorOnce } from '@/lib/analytics-client';
import { BRAND, YEARLY, YEARLY_PRICE, money } from '@/lib/config';
import { PRICE_LINE, renewalDate, renewalTerms } from '@/lib/consent';
import { paymentFailure } from '@/lib/declines';
import { isEmail } from '@/lib/target';
import { adEvent } from '@/components/Ads';
import { CHECKOUT_ID, FORM_ID, OPEN_EVENT, openCheckout, type OpenDetail } from '@/lib/unlock';
import { useRemovalPlan } from './RemovalPlan';

const stripePromise = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ? loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY) : null;
/** "$0.99": today and at every renewal. */
const PRICE = money(YEARLY.amount, YEARLY.currency);

/** TikTok / Instagram / Facebook in-app browsers: Apple Pay is switched off there, card is the main path. */
function inAppBrowser(): string | null {
  if (typeof navigator === 'undefined') return null;
  const ua = navigator.userAgent;
  if (/musical_ly|BytedanceWebview|TikTok/i.test(ua)) return 'TikTok';
  if (/Instagram/i.test(ua)) return 'Instagram';
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'Facebook';
  return null;
}

export type PaywallProps = {
  scanId: string;
  name: string;
  headline: string;
  total: number;
  /** Too few surface hits for "reveal all": the checkout sells the deep scan itself. */
  low: boolean;
  /** Under the automatic-refund line right now (the deep scan may still lift it). */
  autoRefundBelow: number;
  /** Findings that count for that refund: the "possible" matches don't. */
  confirmed: number;
  /** Data brokers among the results. */
  brokers: number;
  /** Known data breaches the address is in (part of the total). */
  breaches: number;
  images: number;
  /** People-search sites nothing was matched on. Not part of the total. */
  directories: number;
  canPay: boolean;
  payBlockedReason: string | null;
  /** The email they scanned, or gave during the scan — prefilled on the card form. */
  email?: string | null;
  openOnLoad: boolean;
  refundDays: number;
  /** What the charge looks like on a card statement. */
  descriptor: string;
  /** Real count of paid unlocks in the last 7 days (null below the display threshold). */
  unlocksThisWeek: number | null;
};

const s1 = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

const scrollToForm = () =>
  document.getElementById(FORM_ID)?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

/**
 * The checkout, embedded in the page at the end of the dossier (#unlock-dossier). One plan, one price.
 * Nothing covers the proof above it: every "unlock" tap just scrolls to its payment form (#checkout-form).
 */
export function PaywallController(p: PaywallProps) {
  const [label, setLabel] = useState<string | null>(null);
  /** Close enough to load Stripe's fields (they stay mounted from then on, so nothing typed is ever lost). */
  const [near, setNear] = useState(false);
  /** The checkout fills the middle of the screen. */
  const [inView, setInView] = useState(false);
  const section = useRef<HTMLElement>(null);
  const viewed = useRef(false);
  /** They have scrolled, tapped or typed on this page. */
  const [active, setActive] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const watch = (cb: (e: IntersectionObserverEntry) => void, rootMargin: string) => {
      const o = new IntersectionObserver((es) => cb(es[es.length - 1]), { rootMargin });
      o.observe(el);
      return o;
    };
    const all = [
      watch((e) => e.isIntersecting && setNear(true), '1200px 0px'),
      watch((e) => setInView(e.isIntersecting), '-40% 0px -40% 0px'),
    ];
    return () => all.forEach((o) => o.disconnect());
  }, []);

  // ?pay=1 (emails, back from a failed 3-D Secure page): straight to the checkout.
  useEffect(() => {
    if (!p.openOnLoad) return;
    setNear(true);
    const t = setTimeout(() => document.getElementById(FORM_ID)?.scrollIntoView({ block: 'start' }), 60);
    return () => clearTimeout(t);
  }, [p.openOnLoad]);

  // Being on screen isn't enough: with few findings the page is so short that the checkout is there from the start, and
  // ?pay=1 or a reload scrolls to it by itself. Those raise "scroll" events too, so this waits for the person's own input.
  useEffect(() => {
    const events = ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const;
    const on = () => {
      setActive(true);
      off();
    };
    const off = () => events.forEach((e) => window.removeEventListener(e, on, true));
    events.forEach((e) => window.addEventListener(e, on, { capture: true, passive: true }));
    return off;
  }, []);

  /** First real look at the checkout (a tap on "unlock", or they scrolled to it and it stayed a second): the paywall view. Once per page view. */
  function markViewed(trigger: 'scroll' | 'cta') {
    if (viewed.current) return;
    viewed.current = true;
    trackBehavior('paywall_viewed', { scanId: p.scanId, trigger });
    adEvent('InitiateCheckout', { scanId: p.scanId, value: YEARLY.amount, currency: YEARLY.currency });
    fetch(`/api/scans/${p.scanId}/flag`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ flag: 'paywall' }) }).catch(() => {});
  }

  useEffect(() => {
    if (!inView || !active) return;
    const t = setTimeout(() => markViewed('scroll'), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView, active]);

  useEffect(() => {
    const h = (e: Event) => {
      e.preventDefault(); // tells the tapped link that the scroll is taken care of (lib/unlock.ts)
      const d = (e as CustomEvent<OpenDetail>).detail;
      const l = d?.label ?? null;
      setLabel(l);
      const from = d?.from ?? (l ? 'item' : 'inline');
      if (!d?.tracked) trackBehavior('unlock_cta_clicked', { scanId: p.scanId, surface: from }); // the sealed items and the floating button report their own
      goToCheckout(from, l);
    };
    window.addEventListener(OPEN_EVENT, h);
    return () => window.removeEventListener(OPEN_EVENT, h);
  });

  function goToCheckout(from: string, item: string | null = null) {
    track('cta_tap', { cta: 'unlock', from, item }, p.scanId);
    setNear(true);
    markViewed('cta');
    requestAnimationFrame(scrollToForm); // after the tapped item's name is in: that line sits above the form and moves it
  }

  return <InlineCheckout {...p} ref={section} ready={near} label={label} onFinish={(url) => router.replace(url)} />;
}

/** Stripe's fields on the slate payment panel (--color-vault, --color-trust). Errors are amber: crimson is the pay button. 16px text: iOS zooms into anything smaller. */
const APPEARANCE: StripeElementsOptions['appearance'] = {
  theme: 'night',
  variables: {
    colorPrimary: '#38BDF8',
    colorBackground: '#1E2332',
    colorText: '#F3F6F9',
    colorTextSecondary: '#A3AEBB',
    colorTextPlaceholder: '#8E98A4',
    colorDanger: '#FBBF24',
    borderRadius: '6px',
    fontFamily: 'system-ui, sans-serif',
    fontSizeBase: '16px',
  },
  rules: {
    '.Input': { border: '1px solid rgba(148, 163, 184, 0.26)', boxShadow: 'none' },
    '.Input:focus': { borderColor: '#38BDF8', boxShadow: '0 0 0 3px rgba(56, 189, 248, 0.14)' },
    '.Tab': { border: '1px solid rgba(148, 163, 184, 0.26)', boxShadow: 'none' },
    '.Label': { color: '#A3AEBB', fontSize: '13px' },
    '.Tab--selected, .Tab--selected:hover, .Tab--selected:focus': { backgroundColor: '#232A3C', borderColor: '#38BDF8', color: '#F3F6F9', boxShadow: 'none' },
    '.TabLabel--selected': { color: '#F3F6F9' },
    '.TabIcon--selected': { fill: '#F3F6F9' },
  },
};

function InlineCheckout(
  p: PaywallProps & {
    ref: React.Ref<HTMLElement>;
    ready: boolean;
    label: string | null;
    onFinish: (url: string) => void;
  },
) {
  const removal = useRemovalPlan();
  const [today] = useState(() => new Date());

  const options: StripeElementsOptions = {
    mode: 'subscription',
    amount: YEARLY.amount,
    currency: YEARLY.currency,
    allowedPaymentMethodTypes: ['card'], // same as the subscription (lib/checkout.ts). Apple Pay and Google Pay are cards; Link is not offered.
    appearance: APPEARANCE,
  };

  // The recurring terms, in plain text right under the pay button (auto-renewal laws want them there).
  // Sent with the payment and stored word for word as the consent record (lib/checkout.ts → consentText).
  const terms = renewalTerms({ renewsOn: renewalDate(today), descriptor: p.descriptor });

  // Third line: the finding they tapped, or the headline for why they came. The plain "Unlock all {n}" ones would repeat the title.
  const title = p.label ? `Starting with ${p.label}${p.total > 1 ? ` + ${p.total - 1} more` : ''}` : p.low || p.headline.startsWith('Unlock all') ? null : p.headline.replace('{n}', String(p.total));
  const value = [
    p.total > 0 ? `${p.total === 1 ? 'The finding' : `All ${p.total} findings`}, unsealed, with the exact link` : '',
    p.breaches > 0 ? `What leaked in ${p.breaches === 1 ? 'the breach' : `each of the ${p.breaches} breaches`}, and what to change first` : '',
    p.images > 0 ? `${p.images === 1 ? 'The photo' : `All ${p.images} photos`}, sharp, with where ${p.images === 1 ? 'it is' : 'they are'} hosted` : '',
    'Deep Archive & Image Scan, run right after you pay',
    p.directories > 0 ? `Removal steps, and opt-out links for ${s1(p.directories, 'people-search site')}` : 'Removal links and steps for every finding',
    'A fresh scan every month, with an email when something new shows up',
  ].filter(Boolean);

  return (
    <section ref={p.ref} id={CHECKOUT_ID} aria-labelledby="unlock-title" className="checkout unlock-card scroll-mt-[64px] overflow-clip rounded-3xl">
      <div className="grid gap-4 border-b border-line p-4 sm:p-6 lg:grid-cols-2 lg:items-center lg:gap-12">
        <div className="min-w-0">
          <h2 id="unlock-title" className="text-[27px] font-semibold leading-[1.1] tracking-tight sm:text-[36px]">{p.low ? 'Unlock your full report & deep archive sweep.' : 'Unlock everything we found.'}</h2>
          {p.low ? (
            <p className="mt-2 max-w-[52ch] text-[15px] leading-snug text-mute">A second, deeper search starts as soon as you pay: Wayback Machine copies, old forums and pastes, image hosts and public records. Your report opens with everything it finds{p.total > 0 && ', plus what the first pass found'}.</p>
          ) : (
          <p className="mt-2 max-w-[52ch] text-[15px] leading-snug text-mute max-sm:hidden">See every exact link, archived post, cached photo, and public record we found — plus <span className="whitespace-nowrap">1-click</span> removal links for anything you want gone.</p>
          )}
          <p className="mt-2 text-[14px] font-medium leading-snug text-silver empty:hidden" aria-live="polite">{title}</p>
        </div>
        {/* What they are about to open, from their own scan */}
        <div className="min-w-0 border-l border-line-strong pl-6 max-lg:hidden">
          <div className="min-w-0">
            <p className="truncate text-[15px] font-medium leading-tight">{p.name}</p>
            <p className="mt-1 text-[13px] leading-snug text-silver">
              {!p.low ? `${s1(p.total, 'finding')} dug up` : p.total > 0 ? `${s1(p.total, 'result')} so far · deep scan ready` : p.directories > 0 ? `${p.directories} broker ${p.directories === 1 ? 'directory' : 'directories'} to check · deep scan ready` : 'Deep archive scan ready'}{p.brokers > 0 && ` · ${s1(p.brokers, 'public record')}`}
            </p>
            {removal && removal.count > 0 && (
              <p className="mt-0.5 text-[13px] leading-snug text-positive-ink" aria-live="polite">
                {s1(removal.count, 'hit')} to wipe · score {removal.plan.now} → ~{removal.after}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-2">
        <div>
          {/* Desktop: the price stays next to the pay button while the longer card form scrolls. */}
          <div className="p-4 sm:p-6 lg:sticky lg:top-14">
          <p className="flex items-baseline gap-2.5">
            <span className="num text-[46px] font-semibold sm:text-[52px] leading-none tracking-tighter text-ink">{PRICE}</span>
            <span className="text-[15px] font-medium leading-snug text-silver">/year <span className="whitespace-nowrap text-mute">(basically free)</span></span>
          </p>
          <p className="mt-2.5 text-[13px] leading-snug text-mute">One plan. Renews yearly at the same {PRICE}.</p>
          <h3 className="mt-5 text-[14px] font-medium text-mute">Opens right after you pay</h3>
          <ul className="mt-2.5 grid gap-2 text-[15px] leading-snug text-ink">
            {value.map((v) => (
              <li key={v} className="flex gap-2.5">
                <IconCheck size={17} className="mt-px shrink-0 text-danger-ink" /> {v}
              </li>
            ))}
          </ul>

          {p.confirmed < p.autoRefundBelow && (
            <p className="mt-4 rounded-xl border border-positive/30 bg-positive/[.08] px-3 py-2.5 text-[13px] leading-snug text-silver">
              If your complete report has fewer than {p.autoRefundBelow} findings, your payment is refunded automatically and you keep the report.{p.total > p.confirmed && ' Results matched on a similar name or username alone don’t count.'}{p.directories > 0 && (p.total > p.confirmed ? ' Neither do the sites to rule out.' : ' Sites to rule out don’t count.')}
            </p>
          )}

          {p.unlocksThisWeek != null && <p className="mt-3 text-[13px] text-silver">{p.unlocksThisWeek.toLocaleString('en-US')} people unlocked their report this week</p>}
          </div>
        </div>

        <div className="p-3 pt-0 sm:p-6 sm:pt-0 lg:pl-0 lg:pt-6">
          <div className="vault p-3.5 pt-4 sm:p-5">
          <p className="mb-3.5 flex items-center justify-center gap-1.5 text-[11.5px] tracking-tight text-silver sm:text-[13px]">
            <IconLock size={14} className="shrink-0 text-positive-ink max-sm:hidden" />
            <span className="whitespace-nowrap">{YEARLY_PRICE} · Cancel in 2 clicks · Instant access</span>
          </p>
          <div id={FORM_ID} className="scroll-mt-[64px]">
          {!p.canPay ? (
            <p className="rounded-xl border border-warn/50 bg-warn/10 p-3 text-sm text-warn-ink">{p.payBlockedReason}</p>
          ) : !stripePromise ? (
            <p className="rounded-xl border border-warn/50 bg-warn/10 p-3 text-sm text-warn-ink">Stripe publishable key missing (NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY).</p>
          ) : p.ready ? (
            <Elements stripe={stripePromise} options={options}>
              <Checkout
                scanId={p.scanId}
                name={p.name}
                cta={`${p.low ? 'Unlock full report' : `Unlock all ${p.total} results`} · ${YEARLY_PRICE}`}
                terms={terms}
                email={p.email ?? ''}
                refundDays={p.refundDays}
                autoRefundBelow={p.autoRefundBelow}
                onFinish={p.onFinish}
              />
            </Elements>
          ) : (
            <div className="flex h-[480px] items-center justify-center text-mute">
              <Spinner />
            </div>
          )}
          </div>

          <p className="mt-4 text-center text-[12px] leading-snug text-mute">Encrypted by Stripe · public sources only · your search is deleted after 30 days · cancel anytime from your account page</p>
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * Once the on-screen keyboard is up, bring the Pay button into the space that's left, but never push the field being
 * typed in out of view. iOS doesn't resize the page for the keyboard, so this measures the visual viewport.
 */
function revealPay(fields: HTMLElement | null, button: HTMLElement | null) {
  const vv = window.visualViewport;
  if (!fields || !button || !vv || vv.scale > 1.05) return;
  const top = vv.offsetTop + 64; // under the sticky header
  const bottom = vv.offsetTop + vv.height;
  const by = Math.min(button.getBoundingClientRect().bottom + 12 - bottom, fields.getBoundingClientRect().top - top);
  if (by > 0) window.scrollBy({ top: by, behavior: 'smooth' });
}

/** What the Apple Pay sheet says about the renewal. */
const applePayYearly = (terms: string) => ({
  recurringPaymentRequest: {
    paymentDescription: 'Full report, yearly',
    managementURL: `${location.origin}/account`,
    billingAgreement: terms,
    regularBilling: { amount: YEARLY.amount, label: 'Yearly', recurringPaymentIntervalUnit: 'year' as const, recurringPaymentIntervalCount: 1 },
  },
});

function Checkout(p: {
  scanId: string;
  name: string;
  cta: string;
  /** Shown next to the pay buttons; paying accepts it. */
  terms: string;
  email: string;
  refundDays: number;
  autoRefundBelow: number;
  onFinish: (url: string) => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [paid, setPaid] = useState(false);
  const [error, setError] = useState<{ message: string; offer?: 'card' | 'wallet' } | null>(null);
  // null = still loading. native = Apple Pay or Google Pay.
  const [wallets, setWallets] = useState<{ native: boolean } | null>(null);
  const [email, setEmail] = useState(p.email);
  const bought = { scanId: p.scanId, plan: 'basic_year', plan_code: planCode('basic_year', YEARLY.amount), amount_cents: YEARLY.amount };
  /** We already know their address: one line instead of a field, until they ask to change it. */
  const [editEmail, setEditEmail] = useState(!isEmail(p.email));
  const payEmail = isEmail(email.trim()) ? email.trim() : p.email;
  const [app] = useState(inAppBrowser);

  // The card form is there from the start: the main button never waits for the wallet check, and a wallet that turns out
  // to be available slots in above it. Until then nothing about wallets is shown.
  const hasExpress = wallets?.native ?? false;
  // In-app browsers switch Apple/Google Pay off, so the line under the pay button must not promise them there.
  const cardOnly = !!app || (wallets !== null && !wallets.native);

  const express = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const fields = useRef<HTMLDivElement>(null);
  const payButton = useRef<HTMLButtonElement>(null);
  const errorBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) errorBox.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);

  /** First tap into the card fields: the same funnel step as when the form had to be opened. */
  const cardTouched = useRef(false);
  function onCardFocus() {
    if (!cardTouched.current) {
      cardTouched.current = true;
      track('card_open', {}, p.scanId);
    }
    setTimeout(() => revealPay(fields.current, payButton.current), 350);
  }

  /** After Stripe confirmed the payment: wait for our side to grant it. Never shows a failure from here on. */
  async function waitForUnlock(purchaseId: string): Promise<'paid' | 'pending'> {
    for (let i = 0; i < 15; i++) {
      try {
        const r = await fetch('/api/checkout/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ purchaseId }) }).then((x) => x.json());
        if (r.status === 'paid') return 'paid';
      } catch {}
      await new Promise((res) => setTimeout(res, 1500));
    }
    return 'pending';
  }

  /**
   * true = paid now; false = nothing was charged (a wallet sheet shows "failed", the card form opens);
   * 'processing' = an earlier payment is being finished (nothing charged now; the page shows "unlocking").
   */
  async function pay(opts: { walletEmail?: string } = {}): Promise<boolean | 'processing'> {
    if (!stripe || !elements) return false;
    const wallet = opts.walletEmail !== undefined;
    setBusy(true);
    setError(null);
    track('cta_tap', { cta: 'pay', plan: 'basic_year', amount: YEARLY.amount, method: wallet ? 'wallet' : 'card', app }, p.scanId);
    adEvent('AddPaymentInfo', { scanId: p.scanId, value: YEARLY.amount, currency: YEARLY.currency });
    trackBehavior('checkout_started', { ...bought, method: wallet ? 'wallet' : 'card' });
    let purchaseId: string;
    try {
      const { error: submitError } = await elements.submit();
      if (submitError) throw submitError;
      const res = await fetch('/api/checkout/intent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scanId: p.scanId, consent: true, consentText: p.terms, email: opts.walletEmail || payEmail }),
      });
      const data = await res.json();
      if (data.unlocked) {
        p.onFinish(`/s/${p.scanId}/report`);
        return true;
      }
      if (data.processing && data.purchaseId) {
        // An earlier payment went through and is being finished — wait for it instead of paying again.
        const earlier: string = data.purchaseId;
        setPaid(true);
        void waitForUnlock(earlier).then(() => p.onFinish(`/s/${p.scanId}/report?purchase=${earlier}&new=1`));
        return 'processing' as const;
      }
      if (!res.ok) throw new Error(data.error ?? 'Payment could not start');
      // Never confirm an amount different from the one shown above the button.
      if (data.amount !== YEARLY.amount) throw new Error('The price changed. Refresh the page and try again.');
      purchaseId = data.purchaseId;

      const { error: confirmError } = await stripe.confirmPayment({
        elements,
        clientSecret: data.clientSecret,
        confirmParams: {
          return_url: `${location.origin}/s/${p.scanId}/report?purchase=${data.purchaseId}&new=1`,
          ...(!wallet ? { payment_method_data: { billing_details: { email: payEmail } } } : {}),
        },
        redirect: 'if_required',
      });
      if (confirmError) throw confirmError;
    } catch (e) {
      // Nothing was charged. Both forms stay mounted, so everything they typed is still there.
      const f = paymentFailure(e);
      setError({ message: f.message, offer: wallet ? 'card' : f.offerOther && wallets?.native ? 'wallet' : undefined });
      track('checkout_error', { message: f.message.slice(0, 120), code: f.code, method: wallet ? 'wallet' : 'card', app }, p.scanId);
      setBusy(false);
      return false;
    }

    // The payment went through. From here: no error messages, no second pay button.
    setPaid(true);
    const result = await waitForUnlock(purchaseId);
    if (result === 'paid') {
      adEvent('Purchase', { scanId: p.scanId, value: YEARLY.amount, currency: YEARLY.currency, eventId: purchaseId, serverSide: false });
      trackBehaviorOnce(`paid_${purchaseId}`, 'checkout_completed', { ...bought, purchase_id: purchaseId });
    }
    // The report page finishes the job if we're still waiting (it shows "unlocking…" and refreshes).
    p.onFinish(`/s/${p.scanId}/report?purchase=${purchaseId}&new=1`);
    return true;
  }

  if (paid)
    return (
      <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-xl border border-vault-border bg-vault-2 p-6 text-center">
        <Spinner className="h-6 w-6 text-silver" />
        <p className="text-[17px] font-medium">Payment received. Running your deep scan…</p>
        <p className="text-[13px] text-mute">Archives, forums and images take up to a minute. Your report opens by itself.</p>
      </div>
    );

  return (
    <div>
      <div ref={express} className="scroll-mt-20">
        <ExpressCheckoutElement
          options={{
            buttonHeight: 52,
            buttonType: { applePay: 'subscribe', googlePay: 'subscribe' },
            buttonTheme: { applePay: 'white', googlePay: 'white' },
            layout: { maxColumns: 1, maxRows: 3 },
            emailRequired: true,
            billingAddressRequired: false,
            business: { name: BRAND }, // the account's public name is another product's
            paymentMethods: { link: 'never', amazonPay: 'never', paypal: 'never', klarna: 'never' },
          }}
          onLoadError={() => {
            setWallets({ native: false });
            track('wallets', { native: false, app, error: true }, p.scanId);
          }}
          onReady={(e) => {
            const m = e.availablePaymentMethods;
            const native = !!(m?.applePay || m?.googlePay);
            setWallets({ native });
            track('wallets', { native, applePay: !!m?.applePay, googlePay: !!m?.googlePay, app }, p.scanId);
          }}
          onClick={({ resolve }) => {
            setError(null);
            trackBehavior('unlock_cta_clicked', { scanId: p.scanId, surface: 'wallet_button' });
            resolve({ applePay: applePayYearly(p.terms) });
          }}
          onConfirm={async (event) => {
            const ok = await pay({ walletEmail: event.billingDetails?.email ?? '' });
            if (ok !== true) event.paymentFailed({ reason: 'fail' });
          }}
        />
      </div>

      {/* A wallet button is a pay button too, so it carries its own one-line price. The full terms are under the main button. */}
      {hasExpress && <p className="mt-2 text-center text-[12px] leading-snug text-silver">{PRICE_LINE}</p>}

      {error && (
        <div ref={errorBox} className="mt-3 scroll-my-24 rounded-xl border border-warn/50 bg-warn/10 p-3 text-sm text-warn-ink" role="alert">
          <p>{error.message}</p>
          {error.offer && (
            <button
              onClick={() => {
                track('pay_other_method', { to: error.offer }, p.scanId);
                (error.offer === 'wallet' ? express : card).current?.scrollIntoView({ block: 'start' });
              }}
              className="mt-1 h-11 font-medium text-ink underline underline-offset-2"
            >
              {error.offer === 'wallet' ? 'Use Apple Pay or Google Pay instead' : 'Pay with a card instead'}
            </button>
          )}
        </div>
      )}

      {hasExpress && (
        <div className="my-4 flex items-center gap-3 text-[12px] text-mute" role="separator" aria-label="or pay with card">
          <span className="h-px flex-1 bg-vault-border" />
          or pay with card
          <span className="h-px flex-1 bg-vault-border" />
        </div>
      )}

        <div ref={card} className="scroll-mt-20">
          {app && wallets?.native === false && (
            <p className="mb-2 text-[12px] leading-snug text-mute">Apple Pay and Google Pay don&apos;t work inside {app}&apos;s browser — card payment works the same.</p>
          )}
          {editEmail ? (
            <div className="mb-3">
              <label htmlFor="checkout-email" className="mb-1 block text-[13px] text-mute">Email</label>
              <input
                id="checkout-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={200}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="field h-12 px-3! text-[16px]"
              />
            </div>
          ) : (
            <p className="mb-3 flex min-h-11 items-center gap-2 rounded-[10px] border border-vault-border bg-vault-2 pl-3 text-[14px]">
              <IconCheck size={14} className="shrink-0 text-positive-ink" />
              <span className="min-w-0 flex-1 truncate text-silver">{p.email}</span>
              <button type="button" onClick={() => setEditEmail(true)} className="h-11 shrink-0 px-3 text-[13px] text-mute underline underline-offset-2 hover:text-ink">
                Change
              </button>
            </p>
          )}
          <div ref={fields}>
          {/* Stripe's own renewal sentence for cards is off: it would sit above the button, and <Terms> below says it in full. */}
          <PaymentElement
            options={{ layout: 'tabs', terms: { card: 'never', applePay: 'never', googlePay: 'never' }, wallets: { applePay: 'auto', googlePay: 'auto', link: 'never' }, applePay: applePayYearly(p.terms), defaultValues: { billingDetails: { email: p.email } }, fields: { billingDetails: { email: 'never' } } }}
            onFocus={onCardFocus}
            onLoadError={(e) => setError({ message: e.error?.message ?? 'Card form could not load.' })}
          />
          </div>
          <button
            ref={payButton}
            onClick={() => {
              if (!isEmail(payEmail)) return setError({ message: 'Add your email. It is how you sign back in to your report.' });
              trackBehavior('unlock_cta_clicked', { scanId: p.scanId, surface: 'pay_button' });
              pay();
            }}
            disabled={busy || !stripe}
            className="btn-primary btn-danger mt-3 min-h-[60px]! gap-1.5! px-2! text-[clamp(14px,4.1vw,17px)]! leading-tight"
          >
            {busy ? <Spinner /> : <><IconLock size={18} /> {p.cta}</>}
          </button>
          {/* Both are real: app/api/account/refund (self-serve) and lib/checkout.ts → grant (automatic). */}
          <ul className="mt-2.5 grid gap-1.5 rounded-xl border border-positive/30 bg-positive/[.08] px-3 py-2.5 text-[13px] leading-snug text-silver">
            <li className="flex gap-2">
              <IconShield size={16} className="mt-px shrink-0 text-positive-ink" />
              <span><b className="font-medium text-positive-ink">{p.refundDays}-day 1-tap refund</b> on your account page. No questions.</span>
            </li>
            <li className="flex gap-2">
              <IconShield size={16} className="mt-px shrink-0 text-positive-ink" />
              <span><b className="font-medium text-positive-ink">Fewer than {p.autoRefundBelow} confirmed findings?</b> Refunded automatically, and you keep the report.</span>
            </li>
          </ul>
          <Terms text={p.terms} />
          {/* Apple and Google Pay are only promised where this browser offers them */}
          <p className="mt-3.5 text-center text-[13px] leading-snug text-silver">
            {[...(cardOnly ? ['Secure card checkout'] : ['Apple Pay', 'Google Pay']), 'Instant access', 'Cancel anytime'].join(' · ')}
          </p>
        </div>
      <p className="mt-3 text-center text-[12px] leading-snug text-mute">{isEmail(p.name) ? 'Any card or wallet works. Only unlock a report for an email address that is yours.' : 'Any card or wallet works. Only unlock a report about yourself.'}</p>
    </div>
  );
}

/** Clickwrap: the subscription terms paying accepts, always in full under the main pay button and its two guarantees. */
function Terms({ text }: { text: string }) {
  return <p className="mt-3 text-[13px] leading-relaxed text-silver">{text}</p>;
}

/** Desktop's way down to the checkout (phones have the sticky bar). */
export function InlineUnlock({ total, low, className = '' }: { total: number; low: boolean; className?: string }) {
  return (
    <button onClick={() => openCheckout({})} className={`btn-primary ${className}`}>
      <IconLock size={16} /> {low ? 'Run Deep Archive & Image Scan' : `Reveal all ${total} findings`}
    </button>
  );
}
