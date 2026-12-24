'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { loadStripe, type StripeElementsOptions } from '@stripe/stripe-js';
import { Elements, ExpressCheckoutElement, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { track } from '@/components/track';
import { Spinner } from '@/components/ui';
import { IconCheck, IconLock } from '@/components/icons';
import { planCode, trackBehavior, trackBehaviorOnce } from '@/lib/analytics-client';
import { BRAND, DAILY_PRICE, FIRST50, PRICES, YEARLY, YEARLY_PRICE, money } from '@/lib/config';
import { INTRO_PRICE_LINE, PRICE_LINE, WITHDRAWAL_WAIVER, renewalDate, renewalTerms } from '@/lib/consent';
import { paymentFailure } from '@/lib/declines';
import { severity } from '@/lib/scoring';
import { isEmail } from '@/lib/target';
import { adEvent } from '@/components/Ads';
import { CARD_FIELDS_ID, CHECKOUT_ID, EXIT_EVENT, FORM_ID, PAY_STEP_ID, OFFER_EVENT, OPEN_EVENT, dropBackGuard, exitShown, isPaying, markExitShown, openCheckout, setPaying, type OpenDetail } from '@/lib/unlock';
import { ExpiryCountdown, useTimeLeft } from './ExpiryCountdown';
import { ScoreSimulator, type ScorePlan } from './ScoreSimulator';
import { WhyNow } from './WhyNow';

const STRIPE_KEY = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
/** Stripe.js, or null when it couldn't load (ad blocker, network). Never rejects: <Elements> doesn't handle a rejected promise. */
const loadStripeJs = () => (STRIPE_KEY ? loadStripe(STRIPE_KEY).catch(() => null) : null);
/** Started with the page; "Try again" makes a fresh one (loadStripe forgets a failed script load). */
const stripePromise = loadStripeJs();
/** How long Stripe.js and the card fields get to become ready, per attempt, before the "Try again" screen. */
const LOAD_TIMEOUT_MS = 20_000;
/** "$0.99": today and at every renewal. */
const PRICE = money(YEARLY.amount, YEARLY.currency);
/** "$1.99": the optional AI deep read, once. */
const DEEP_READ_PRICE = money(PRICES.deep_read, YEARLY.currency);
/** The first-year offer's price, charged today when it is applied. */
const INTRO_PRICE = money(FIRST50.amount, YEARLY.currency);
const dueToday = (intro: boolean) => (intro ? FIRST50.amount : YEARLY.amount);
/** "$2.98": both, when the deep read is ticked. */
const withDeepReadPrice = (intro: boolean) => money(dueToday(intro) + PRICES.deep_read, YEARLY.currency);
/** Next to every pay button while the deep read is ticked: it is a second charge, and a wallet sheet only shows the first. */
/** Under the consent box, right above the card form. */
const TRUST_LINE = 'Secure payment by Stripe · Cancel anytime from your email link';
const DEEP_READ_TERMS = `Plus ${DEEP_READ_PRICE} once for the AI deep read, as a separate payment on the same card right after. It does not renew.`;

type InApp = 'TikTok' | 'Instagram' | 'Facebook';
/** TikTok / Instagram / Facebook in-app browsers: Apple Pay is switched off there, card is the main path. */
function inAppBrowser(): InApp | null {
  if (typeof navigator === 'undefined') return null;
  const ua = navigator.userAgent;
  if (/musical_ly|BytedanceWebview|TikTok/i.test(ua)) return 'TikTok';
  if (/Instagram/i.test(ua)) return 'Instagram';
  if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(ua)) return 'Facebook';
  return null;
}
type Os = 'ios' | 'android' | 'other';
function platform(): Os {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'other';
}

/** Apple and Google Pay are only promised where the browser offers them. */
type Wallet = 'apple' | 'google' | 'card';
const WALLET_LABEL: Record<Wallet, string> = { apple: 'Apple Pay', google: 'Google Pay', card: 'Secure card' };
/** Unpaid: a low score is not an all-clear (sites still unchecked), so silver, never the "protected" green. */
const SCORE_INK = { high: 'text-danger-ink', medium: 'text-warn-ink', low: 'text-ink' } as const;

/**
 * The FIRST50 offer: 40 seconds after the first look at the checkout, as the last chance on the third, or right away when they
 * leave the checkout without paying (Abandon). The server decides, once per scan (api/scans/[id]/flag).
 */
type Offer = 'first_year' | 'last_chance';
/** How they left the checkout. Phones never send the desktop mouse exit, so these are what reach them. */
type Abandon = 'checkout_dismiss' | 'wallet_cancel' | 'tab_return' | 'back' | 'mouse';

export type PaywallProps = {
  scanId: string;
  name: string;
  /** May hold {n} (results found) and {records} (recordCount). */
  headline: string;
  /** Every record in the file, from buildTeaser → compiledCount. */
  recordCount: number;
  /** The score as computed: never raised, never rounded up. */
  score: number;
  total: number;
  /** Too few surface hits for "reveal all": the checkout sells the deep scan itself. */
  low: boolean;
  /** What the removals do to the score (lib/view.ts → removalPlan). Null when there is no plan. */
  plan: ScorePlan | null;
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
  /** What the charge looks like on a card statement. */
  descriptor: string;
  /** Real count of paid unlocks in the last 7 days (null below the display threshold). */
  unlocksThisWeek: number | null;
  /** When this scan's 24 hours end (ISO date, lib/expiry.ts). The checkout keeps working after it. */
  expiresAt: string;
  /** The AI is configured (lib/ai → aiEnabled), so the deep read can be offered. */
  deepReadOffer: boolean;
  /** Where to write when the payment form won't load (lib/config → SUPPORT_EMAIL, read on the server). */
  supportEmail?: string;
  /** This visitor's arm of the conv_copy_v1 test (lib/flags.ts), sent with the funnel events. */
  abVariant: 'control' | 'curiosity';
};

const s1 = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/**
 * To the pay step (consent box, card fields, pay button), or the whole form before it has rendered. In Facebook / Instagram /
 * TikTok it jumps there at once: their web views animate long smooth scrolls slowly, and that wait is where taps were lost.
 */
const scrollToForm = () =>
  (document.getElementById(PAY_STEP_ID) ?? document.getElementById(FORM_ID))?.scrollIntoView({
    block: 'start',
    behavior: inAppBrowser() || window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  });

/**
 * The checkout, embedded in the page at the end of the dossier (#unlock-dossier). One plan, one price.
 * Nothing covers the proof above it: every "unlock" tap just scrolls to its payment form (#checkout-form).
 */
export function PaywallController(p: PaywallProps) {
  const [label, setLabel] = useState<string | null>(null);
  /**
   * Stripe's fields are mounted (they stay mounted from then on, so nothing typed is ever lost). Set right after the page has
   * hydrated, so an unlock tap lands on ready fields (a skeleton holds their place until then). Mounting creates nothing on our side or in Stripe: the payment is only
   * created by /api/checkout/intent when the pay button is pressed.
   */
  const [near, setNear] = useState(false);
  /** The checkout fills the middle of the screen. */
  const [inView, setInView] = useState(false);
  const section = useRef<HTMLElement>(null);
  const viewed = useRef(false);
  /** They have scrolled, tapped or typed on this page. */
  const [active, setActive] = useState(false);
  const [offer, setOffer] = useState<Offer | null>(null);
  /** They tapped the offer: everything below shows and charges its price. Never applied by itself. */
  const [intro, setIntro] = useState(false);
  /** When the offer may be asked for (Date.now()). */
  const [offerAt, setOfferAt] = useState<number | null>(null);
  const opened = useRef(false);
  /** The offer sheet over the page, for someone who left the checkout. Once per scan. */
  const [nudge, setNudge] = useState<Abandon | null>(null);
  /** Asked the server about leaving once on this page view (it answers at most once per scan anyway). */
  const askedAbandon = useRef(false);
  /** The checkout was on screen after they started to pay: scrolling away from it from here is leaving it. */
  const openInView = useRef(false);
  /** The tab was hidden while the checkout was open and nothing was being paid. */
  const leftTab = useRef(false);
  const router = useRouter();
  /** First unlock tap (performance.now()), and whether the form was already mounted then. */
  const tapAt = useRef<number | null>(null);
  const mountedAtTap = useRef(false);
  /** The card fields have reported ready. */
  const formReady = useRef(false);
  /** A tap landed before the form was ready: scroll to it once more when it is, unless they scroll themselves first. */
  const reScroll = useRef(false);
  /** unlock_to_form: sent (or being watched for) on this page view. */
  const formTimed = useRef(false);

  /**
   * unlock_to_form: ms from the first unlock tap until the card fields are both ready and on screen, once per page view.
   * Called on the tap and when the fields report ready; whichever comes second starts watching the fields.
   */
  function timeUnlockToForm() {
    const tapped = tapAt.current;
    const el = document.getElementById(CARD_FIELDS_ID);
    if (tapped === null || !formReady.current || formTimed.current || !el) return;
    formTimed.current = true;
    const o = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        o.disconnect();
        const app = inAppBrowser();
        track('unlock_to_form', { unlock_to_form_ms: Math.round(performance.now() - tapped), app, os: platform(), preloaded: mountedAtTap.current }, p.scanId);
      },
      { threshold: 0.5 },
    );
    o.observe(el);
  }

  // Preload the payment form as soon as the results page is up (Stripe.js itself starts loading with this module), so an unlock
  // tap lands on ready fields. Only the iframes: nothing is created on our side or in Stripe until the pay button.
  useEffect(() => setNear(true), []);

  // Their own scrolling or keys after a tap drop the pending re-scroll. These fire before the click of the same gesture.
  useEffect(() => {
    const events = ['wheel', 'touchmove', 'keydown'] as const;
    const cancel = () => {
      reScroll.current = false;
    };
    events.forEach((e) => window.addEventListener(e, cancel, { capture: true, passive: true }));
    return () => events.forEach((e) => window.removeEventListener(e, cancel, true));
  }, []);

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
    const t = setTimeout(() => (document.getElementById(PAY_STEP_ID) ?? document.getElementById(FORM_ID))?.scrollIntoView({ block: 'start' }), 60);
    return () => clearTimeout(t);
  }, [p.openOnLoad]);

  // Being on screen isn't enough: with few findings the page is so short that the checkout is there from the start, and
  // ?pay=1 or a reload scrolls to it by itself. Those raise "scroll" events too, so this waits for the person's own input.
  useEffect(() => {
    const events = ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const;
    const on = () => {
      setActive(true);
      setNear(true); // their first input: load the payment form now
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
    void flag('paywall').then((r) => {
      if (r?.offer) setOffer(r.offer);
      else if (typeof r?.offerInMs === 'number') setOfferAt(Date.now() + r.offerInMs);
    });
  }

  const flag = (name: 'paywall' | 'downsell' | 'checkout_open' | 'abandon', value?: string): Promise<{ offer?: Offer; offerInMs?: number } | null> =>
    fetch(`/api/scans/${p.scanId}/flag`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ flag: name, value }), keepalive: true })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);

  /** They started to pay: an unlock tap, the card fields or a wallet. Once per page view. */
  function markOpened() {
    if (opened.current) return;
    opened.current = true;
    void flag('checkout_open');
  }

  // The offer is shown once, so it waits until the checkout is on screen, and never changes the price under a running payment.
  useEffect(() => {
    if (offerAt === null || offer || !inView) return;
    let t: ReturnType<typeof setTimeout>;
    const ask = () => {
      if (isPaying()) {
        t = setTimeout(ask, 2000);
        return;
      }
      setOfferAt(null);
      void flag('downsell').then((r) => r?.offer && setOffer(r.offer));
    };
    t = setTimeout(ask, Math.max(0, offerAt - Date.now()));
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerAt, offer, inView]);

  /**
   * They looked at the checkout and left it without paying. Shows the first-year offer once per scan, only when the server
   * confirms it (FIRST50 still open, nothing bought). `sheet`: put it on screen over the page; the leave reminder (ExitIntent)
   * shows it in its own dialog instead.
   */
  function abandon(trigger: Abandon, sheet = true) {
    if (!p.canPay || !viewed.current || intro || isPaying()) return;
    const k = `mirror_once_offer_nudge_${p.scanId}`;
    const nudged = () => {
      try {
        return !!localStorage.getItem(k);
      } catch {
        return false;
      }
    };
    const show = () => {
      if (!sheet || nudged() || exitShown() || isPaying()) return;
      try {
        localStorage.setItem(k, '1');
      } catch {}
      markExitShown(); // the leave reminder doesn't follow it
      setNudge(trigger);
      track('exit_offer_shown', { trigger, offer: 'first_year' }, p.scanId);
      trackBehavior('exit_intent_shown', { scanId: p.scanId, trigger, offer: 'first_year' });
    };
    if (offer) {
      // Already offered in the form (the 40 seconds), but they left without taking it: one reminder, no new offer.
      if (offer === 'first_year') show();
      return;
    }
    if (askedAbandon.current) return;
    askedAbandon.current = true;
    void flag('abandon', trigger).then((r) => {
      if (r?.offer !== 'first_year') return;
      setOfferAt(null);
      setOffer('first_year');
      window.dispatchEvent(new CustomEvent(OFFER_EVENT));
      show();
    });
  }

  // Leaving the checkout on a phone: scrolling away from it after they started to pay.
  useEffect(() => {
    if (inView) {
      if (opened.current) openInView.current = true;
      return;
    }
    if (!openInView.current) return;
    openInView.current = false;
    abandon('checkout_dismiss');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView]);

  // Leaving the tab during the checkout (another app, the card in a banking app, a price comparison) and coming back.
  useEffect(() => {
    const vis = () => {
      if (document.visibilityState === 'hidden') {
        if ((opened.current || viewed.current) && !isPaying()) leftTab.current = true;
      } else if (leftTab.current) {
        leftTab.current = false;
        abandon('tab_return');
      }
    };
    document.addEventListener('visibilitychange', vis);
    return () => document.removeEventListener('visibilitychange', vis);
  });

  // The leave reminder is up (Back on a phone, the pointer leaving on a desktop): it may name the offer.
  useEffect(() => {
    const h = (e: Event) => {
      const trigger = (e as CustomEvent<Abandon>).detail;
      if (offer === 'first_year' && !intro) window.dispatchEvent(new CustomEvent(OFFER_EVENT));
      else abandon(trigger === 'mouse' ? 'mouse' : 'back', false);
    };
    window.addEventListener(EXIT_EVENT, h);
    return () => window.removeEventListener(EXIT_EVENT, h);
  });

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
      if (d?.applyOffer && offer && !intro) applyOffer(from);
      if (!d?.tracked) trackBehavior('unlock_cta_clicked', { scanId: p.scanId, surface: from }); // the sealed items and the floating button report their own
      goToCheckout(from, l);
    };
    window.addEventListener(OPEN_EVENT, h);
    return () => window.removeEventListener(OPEN_EVENT, h);
  });

  function goToCheckout(from: string, item: string | null = null) {
    track('cta_tap', { cta: 'unlock', from, item }, p.scanId);
    if (tapAt.current === null) {
      tapAt.current = performance.now();
      mountedAtTap.current = formReady.current;
    }
    if (!formReady.current) reScroll.current = true;
    setNear(true);
    markViewed('cta');
    markOpened();
    requestAnimationFrame(() => {
      scrollToForm(); // after the tapped item's name is in: that line sits above the form and moves it
      timeUnlockToForm();
    });
  }

  /** The card fields are ready: measured once, and a tap that came too early lands on the finished form. */
  function onFormReady() {
    if (formReady.current) return;
    formReady.current = true;
    const tapped = tapAt.current;
    track('checkout_ready', { ms_since_tap: tapped === null ? null : Math.round(performance.now() - tapped), preloaded: tapped === null || mountedAtTap.current }, p.scanId);
    if (reScroll.current) {
      reScroll.current = false;
      requestAnimationFrame(scrollToForm);
    }
    timeUnlockToForm();
  }

  function applyOffer(from: string) {
    track('cta_tap', { cta: 'downsell_apply', kind: offer, from }, p.scanId);
    setIntro(true);
  }

  return (
    <>
    {nudge && offer === 'first_year' && !intro && (
      <OfferSheet
        onApply={() => {
          setNudge(null);
          applyOffer(`nudge_${nudge}`);
          goToCheckout('offer_sheet');
        }}
        onClose={() => {
          track('cta_tap', { cta: 'downsell_dismiss', from: nudge }, p.scanId);
          setNudge(null);
        }}
      />
    )}
    <InlineCheckout
      {...p}
      ref={section}
      ready={near}
      label={label}
      offer={offer}
      intro={intro}
      onApply={() => applyOffer('form')}
      // After the closed sheet has stopped counting as a running payment (setPaying runs after the render).
      onWalletCancel={() => setTimeout(() => abandon('wallet_cancel'), 400)}
      onOfferGone={() => {
        setIntro(false);
        setOffer(null);
      }}
      onOpened={markOpened}
      onFormReady={onFormReady}
      onFinish={(url) => void dropBackGuard().then(() => router.replace(url))}
    />
    </>
  );
}

/**
 * The first-year offer for someone who left the checkout: a small sheet at the bottom, over the page. Says what today costs
 * and what every renewal costs. No timer, no "only N left". Applies only when tapped.
 */
function OfferSheet({ onApply, onClose }: { onApply: () => void; onClose: () => void }) {
  const primary = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    primary.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 sm:items-center" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal aria-labelledby="offer-title" className="animate-sheet safe-bottom w-full max-w-md border-t border-line-strong bg-surface px-5 pt-6 sm:rounded-3xl sm:border sm:px-7">
        <h2 id="offer-title" className="font-display text-[30px] leading-[1.08] text-balance">
          First year <span className="num">{INTRO_PRICE}</span> instead of <span className="num">{PRICE}</span>
        </h2>
        <p className="mt-2 text-[15px] leading-snug text-silver">Renews at {YEARLY_PRICE} after the first year. Cancel anytime from your account page.</p>
        <button ref={primary} type="button" onClick={onApply} className="btn-primary btn-danger mt-5">
          <IconLock size={16} /> Use {INTRO_PRICE} first year
        </button>
        <button type="button" onClick={onClose} className="mb-1 mt-1 min-h-11 w-full py-3 text-sm text-mute underline underline-offset-2">
          Not now
        </button>
      </div>
    </div>
  );
}

/** Stripe's fields on the checkout sheet: the same surface, rules and type as our own fields. Errors are ochre: crimson is the pay button. 16px text: iOS zooms into anything smaller. */
const APPEARANCE: StripeElementsOptions['appearance'] = {
  theme: 'night',
  variables: {
    colorPrimary: '#ECEEF2',
    colorBackground: '#12141A',
    colorText: '#ECEEF2',
    colorTextSecondary: '#8B92A0',
    colorTextPlaceholder: '#8B92A0',
    colorDanger: '#D6A251',
    borderRadius: '3px',
    fontFamily: '"DM Sans", system-ui, sans-serif',
    fontSizeBase: '16px',
  },
  rules: {
    '.Input': { border: '1px solid rgba(236, 238, 242, 0.18)', boxShadow: 'none' },
    '.Input:focus': { borderColor: 'rgba(236, 238, 242, 0.5)', boxShadow: '0 0 0 3px rgba(236, 238, 242, 0.07)' },
    '.Tab': { border: '1px solid rgba(236, 238, 242, 0.18)', boxShadow: 'none' },
    '.Label': { color: '#8B92A0', fontSize: '14px' },
    '.Tab--selected, .Tab--selected:hover, .Tab--selected:focus': { backgroundColor: '#171A22', borderColor: 'rgba(236, 238, 242, 0.5)', color: '#ECEEF2', boxShadow: 'none' },
    '.TabLabel--selected': { color: '#ECEEF2' },
    '.TabIcon--selected': { fill: '#ECEEF2' },
  },
};

/** DM Sans inside Stripe's frame, which can't see the page's own fonts. Served by us (next.config.ts lets the frame read it), so no font service learns who is paying. Stripe only takes https, so a local http page falls back to the system font. */
const STRIPE_FONTS: StripeElementsOptions['fonts'] =
  typeof window === 'undefined' || window.location.protocol !== 'https:' ? [] : [{ family: 'DM Sans', src: `url(${window.location.origin}/fonts/dm-sans-latin.woff2)`, weight: '400 700', display: 'swap' }];

function InlineCheckout(
  p: PaywallProps & {
    ref: React.Ref<HTMLElement>;
    ready: boolean;
    label: string | null;
    offer: Offer | null;
    /** The first-year offer is applied. */
    intro: boolean;
    onApply: () => void;
    /** The server couldn't honour it: back to the flat price. */
    onOfferGone: () => void;
    /** They closed the Apple Pay / Google Pay sheet without paying. */
    onWalletCancel: () => void;
    onOpened: () => void;
    onFormReady: () => void;
    onFinish: (url: string) => void;
  },
) {
  const [today] = useState(() => new Date());
  /** This attempt's Stripe.js. "Try again" swaps in a fresh one and remounts <Elements> (keyed by attempt). */
  const [stripe, setStripe] = useState(() => ({ promise: stripePromise, attempt: 0 }));
  /** The payment form didn't load: Stripe.js is missing, the card fields reported a load error, or neither was ready in time. */
  const [loadFailed, setLoadFailed] = useState(false);
  /** The attempt that already failed (one error screen and one event per attempt, whichever cause came first). */
  const failedAttempt = useRef<number | null>(null);
  /** The attempt whose card fields reported ready. From then on nothing replaces the form: they may be typing in it. */
  const readyAttempt = useRef<number | null>(null);
  const loadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function failLoad(stage: 'stripe_js' | 'payment_element' | 'timeout', extra: { message?: string; reason?: 'timeout'; stripe_js?: boolean } = {}) {
    if (failedAttempt.current === stripe.attempt || readyAttempt.current === stripe.attempt) return;
    failedAttempt.current = stripe.attempt;
    setLoadFailed(true);
    const { message, ...rest } = extra;
    track('checkout_load_error', { stage, attempt: stripe.attempt, ...rest, ...(message ? { message: message.slice(0, 120) } : {}) }, p.scanId);
  }
  /** The form is being loaded for this attempt (and isn't showing the error). */
  const loading = p.ready && p.canPay && !!stripe.promise && !loadFailed;
  // A form that is neither ready nor failed after LOAD_TIMEOUT_MS gets the "Try again" screen. Per attempt: "Try again"
  // starts a fresh timer. Never once the card fields are ready, and never while a payment (e.g. a wallet sheet) is running.
  useEffect(() => {
    if (!loading || readyAttempt.current === stripe.attempt) return;
    const attempt = stripe.attempt;
    let jsLoaded = false;
    void stripe.promise?.then((s) => {
      jsLoaded = !!s;
    });
    const t = setTimeout(() => {
      loadTimer.current = null;
      if (readyAttempt.current === attempt || isPaying()) return;
      failLoad('timeout', { reason: 'timeout', stripe_js: jsLoaded });
    }, LOAD_TIMEOUT_MS);
    loadTimer.current = t;
    return () => {
      clearTimeout(t);
      if (loadTimer.current === t) loadTimer.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, stripe]);
  function onFormReady() {
    readyAttempt.current = stripe.attempt;
    if (loadTimer.current) {
      clearTimeout(loadTimer.current);
      loadTimer.current = null;
    }
    p.onFormReady();
  }
  // Only once the form is wanted.
  useEffect(() => {
    if (!p.ready || !stripe.promise) return;
    let live = true;
    void stripe.promise.then((s) => {
      if (live && !s) failLoad('stripe_js');
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.ready, stripe]);
  function retryLoad() {
    track('cta_tap', { cta: 'checkout_retry', attempt: stripe.attempt + 1 }, p.scanId);
    setLoadFailed(false);
    setStripe((s) => ({ promise: loadStripeJs(), attempt: s.attempt + 1 }));
  }
  /** What this browser can pay with, for the trust row. null until Stripe says so, or an in-app browser rules wallets out. */
  const [wallet, setWallet] = useState<Wallet | null>(null);
  useEffect(() => {
    if (inAppBrowser()) setWallet('card');
  }, []);

  // One object until the offer is tapped: a new one makes Stripe update the fields, which must not happen while someone types in them.
  const options = useMemo<StripeElementsOptions>(
    () => ({
      mode: 'subscription',
      amount: dueToday(p.intro),
      currency: YEARLY.currency,
      // Same as the subscription (lib/checkout.ts → checkoutMethodTypes). Apple Pay and Google Pay are cards. Link only shows as an
      // express button (most phones here have no Apple Pay or Google Pay); if the account doesn't offer it, cards work the same.
      allowedPaymentMethodTypes: ['card', 'link'],
      appearance: APPEARANCE,
      fonts: STRIPE_FONTS,
    }),
    [p.intro],
  );

  // The recurring terms, in plain text right under the pay button (auto-renewal laws want them there).
  // Sent with the payment and stored word for word as the consent record (lib/checkout.ts → consentText).
  const terms = renewalTerms({ renewsOn: renewalDate(today), descriptor: p.descriptor, intro: p.intro });

  const headline = p.low ? 'Unlock your full report & deep archive sweep.' : p.headline.replace('{n}', String(p.total)).replace('{records}', String(p.recordCount));
  // The finding they tapped, named under the headline.
  const starting = p.label ? `Starting with ${p.label}${p.total > 1 ? ` + ${p.total - 1} more` : ''}` : null;
  const photos = p.images > 0 ? `${p.total > 0 ? (p.images === 1 ? 'the photo' : `${p.images} photos`) : p.images === 1 ? 'The photo' : `All ${p.images} photos`}` : '';
  const found = p.total > 0 ? (p.total === 1 ? 'The finding' : `All ${p.total} findings`) : '';
  // Always five rows, each one something this report really has.
  const checklist = [
    found || photos ? `${[found, photos].filter(Boolean).join(' and ')}, unsealed, with the exact link` : 'Everything the deep scan finds, with the exact link',
    p.breaches > 0
      ? `What leaked in ${p.breaches === 1 ? 'the breach' : `each of the ${p.breaches} breaches`}, and what to change first`
      : p.directories > 0
        ? `Opt-out links for ${s1(p.directories, 'people-search site')} to rule out`
        : 'Your report on any device, through a link to your email',
    'Deep Archive & Image Scan, run right after you pay',
    'Removal links and steps for every finding',
    'A fresh scan every month, with an email when something new shows up',
  ];

  return (
    <section ref={p.ref} id={CHECKOUT_ID} aria-labelledby="unlock-title" className="scroll-mt-[64px] border-t border-line-strong pt-9 md:pt-14">
      <div className="grid grid-cols-1 gap-x-16 gap-y-9 lg:grid-cols-2">
        <div className="min-w-0">
          {/* Desktop: the price stays next to the pay button while the longer card form scrolls. */}
          <div className="lg:sticky lg:top-20">
            {/* 1. Headline */}
            <h2 id="unlock-title" className="display text-[42px] sm:text-[56px]">{headline}</h2>
            {p.low && (
              <p className="mt-4 max-w-[52ch] text-[15px] leading-relaxed text-mute">A second, deeper search starts as soon as you pay: Wayback Machine copies, old forums and pastes, image hosts, people-search sites and news. Your report opens with everything it finds{p.total > 0 && ', plus what the first pass found'}.</p>
            )}
            <p className="mt-3 text-[15px] leading-snug text-silver empty:hidden" aria-live="polite">{starting}</p>

            {/* 2. Score, and where the removals take it. With a plan the simulator's first number is the score, so it is shown once. */}
            <div className="mt-7 border-t border-line py-7">
              {p.plan ? (
                <ScoreSimulator plan={p.plan} nowLabel="Your score today" />
              ) : (
                <p>
                  <span className={`numeral text-[92px] sm:text-[128px] ${p.score >= 60 ? 'text-danger' : SCORE_INK[severity(p.score)]}`}>{p.score}</span>
                  <span className="ml-2 font-display text-[30px] leading-none text-mute">/100</span>
                  <span className="mt-4 block text-[14px] leading-snug text-mute">Your score today</span>
                </p>
              )}
            </div>

            {/* 3. Price */}
            <p className="flex items-baseline gap-2.5 border-t border-line pt-6">
              <span className="num text-[44px] leading-none tracking-[-0.06em] text-ink sm:text-[52px]">{p.intro ? INTRO_PRICE : PRICE}</span>
              <span className="text-[17px] text-silver">{p.intro ? 'first year' : '/ year'}</span>
            </p>
            <p className="mt-2 text-[14px] leading-snug text-mute">{p.intro ? `Then ${YEARLY_PRICE}, until you cancel` : `${DAILY_PRICE} a day`}</p>
            <ExpiryCountdown expiresAt={p.expiresAt} className="mt-6" />

            {/* 4. What opens */}
            <ul className="mt-6 grid gap-3 text-[16px] leading-snug text-ink">
              {checklist.map((v) => (
                <li key={v} className="flex gap-2.5">
                  <IconCheck size={17} className="mt-[3px] shrink-0 text-silver" /> <span className="min-w-0">{v}</span>
                </li>
              ))}
            </ul>

            {/* 5. Trust row. Apple Pay / Google Pay only once Stripe says this browser really offers it (never on desktop Chrome
                without a wallet): until then, and without one, "Secure card". Stripe is named once, above the pay buttons. */}
            <p className="mt-7 border-t border-line pt-4 text-[14px] leading-snug text-silver">{[WALLET_LABEL[wallet ?? 'card'], 'Cancel anytime'].join(' · ')}</p>

            {/* 6. Why now: the last thing read before the payment form on a phone. */}
            <WhyNow className="mt-5" />
          </div>
        </div>

        <div className="min-w-0">
          {/* The one raised surface. Everything in it is a row between hairlines. */}
          <div className="sheet px-5 pb-6 sm:px-7">
          <div id={FORM_ID} className="scroll-mt-[64px]">
          {p.offer && p.canPay && <FirstYearOffer offer={p.offer} applied={p.intro} expiresAt={p.expiresAt} onApply={p.onApply} />}
          {!p.canPay ? (
            <p className="pt-5 text-[15px] leading-relaxed text-warn-ink">{p.payBlockedReason}</p>
          ) : !stripe.promise ? (
            <p className="pt-5 text-[15px] leading-relaxed text-warn-ink">Stripe publishable key missing (NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY).</p>
          ) : loadFailed ? (
            <div role="alert" className="flex min-h-[480px] flex-col justify-center py-6">
              <p className="text-[15px] leading-relaxed text-warn-ink">The payment form didn&apos;t load. Check your connection or turn off your ad blocker, then try again.</p>
              <button type="button" onClick={retryLoad} className="btn-primary mt-5">
                Try again
              </button>
              {p.supportEmail && (
                <p className="mt-4 text-[13px] leading-relaxed text-mute">
                  Still not loading? Email <a href={`mailto:${p.supportEmail}`} className="link">{p.supportEmail}</a> and we&apos;ll help.
                </p>
              )}
            </div>
          ) : p.ready ? (
            <Elements key={stripe.attempt} stripe={stripe.promise} options={options}>
              <Checkout
                scanId={p.scanId}
                name={p.name}
                terms={terms}
                email={p.email ?? ''}
                deepReadOffer={p.deepReadOffer}
                intro={p.intro}
                abVariant={p.abVariant}
                onOfferGone={p.onOfferGone}
                onWalletCancel={p.onWalletCancel}
                onOpened={p.onOpened}
                onWallet={setWallet}
                onReady={onFormReady}
                onLoadFailed={(message) => failLoad('payment_element', { message })}
                onFinish={p.onFinish}
              />
            </Elements>
          ) : (
            // The server render, until the page hydrates: the pay step's shape, so nothing jumps when the real one replaces it.
            <div className="pt-5" aria-busy="true" aria-label="Loading the payment form">
              <div className="h-[118px] rounded-[3px] border border-line-strong bg-surface-2/30" />
              <FieldsSkeleton className="mt-4" />
              <div className="mt-4 h-[60px] rounded-[3px] bg-surface-2 motion-safe:animate-pulse" />
            </div>
          )}
          </div>

          {p.unlocksThisWeek != null && <p className="mt-5 border-t border-line pt-4 text-[13px] text-silver">{p.unlocksThisWeek.toLocaleString('en-US')} people unlocked their report this week</p>}
          <p className="mt-4 border-t border-line pt-4 text-[13px] leading-relaxed text-mute">Public sources only · your search is deleted after 30 days · cancel anytime from your account page</p>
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

/** The first-year offer, on top of the payment form. It only changes the price when tapped, and says what the renewal costs. */
function FirstYearOffer({ offer, applied, expiresAt, onApply }: { offer: Offer; applied: boolean; expiresAt: string; onApply: () => void }) {
  const left = useTimeLeft(expiresAt);
  // The hours really left on this scan, never a fixed number. Nothing about expiry once that has passed.
  const expiry = left ? ` — report expires in ${Math.ceil(left / 3_600_000)}h.` : '.';
  return (
    <section aria-label="First-year offer" className="sheet-row" aria-live="polite">
      <p className="font-display text-[28px] leading-tight text-ink">{offer === 'last_chance' ? `Last chance: ${INTRO_PRICE}${expiry}` : `First year ${INTRO_PRICE}`}</p>
      <p className="mt-1.5 text-[14px] leading-snug text-silver">
        {INTRO_PRICE} today instead of {PRICE}. Renews at {YEARLY_PRICE} after the first year, until you cancel.
      </p>
      {applied ? (
        <p className="mt-2 flex min-h-11 items-center gap-2 text-[14px] font-medium text-ink">
          <IconCheck size={16} className="shrink-0" /> Applied to the price below
        </p>
      ) : (
        <button type="button" onClick={onApply} className="btn-ghost mt-2.5">
          Use {INTRO_PRICE} first year
        </button>
      )}
    </section>
  );
}

/** What the Apple Pay sheet says about the renewal. */
const applePayYearly = (terms: string, intro: boolean) => ({
  recurringPaymentRequest: {
    paymentDescription: 'Full report, yearly',
    managementURL: `${location.origin}/account`,
    billingAgreement: terms,
    ...(intro ? { trialBilling: { amount: FIRST50.amount, label: 'First year', recurringPaymentIntervalUnit: 'year' as const, recurringPaymentIntervalCount: 1, recurringPaymentEndDate: renewalDate(new Date()) } } : {}),
    regularBilling: { amount: YEARLY.amount, label: 'Yearly', recurringPaymentIntervalUnit: 'year' as const, recurringPaymentIntervalCount: 1, ...(intro ? { recurringPaymentStartDate: renewalDate(new Date()) } : {}) },
  },
});

function Checkout(p: {
  scanId: string;
  name: string;
  /** Shown next to the pay buttons; paying accepts it. */
  terms: string;
  email: string;
  deepReadOffer: boolean;
  /** The first-year offer is applied: this checkout charges its price. */
  intro: boolean;
  abVariant: 'control' | 'curiosity';
  onOfferGone: () => void;
  onWalletCancel: () => void;
  /** They started to pay. */
  onOpened: () => void;
  /** Tells the trust row what this browser can pay with. */
  onWallet: (w: Wallet) => void;
  /** The card fields are ready to type in. */
  onReady: () => void;
  /** The card fields couldn't load. */
  onLoadFailed: (message?: string) => void;
  onFinish: (url: string) => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [paid, setPaid] = useState(false);
  /** `newCard`: this card won't go through, so the "Try a different card" button is shown. */
  const [error, setError] = useState<{ message: string; offer?: 'card' | 'wallet'; newCard?: boolean } | null>(null);
  /** Bumped by "Try a different card": remounts the card fields empty, so the declined card is gone. */
  const [cardKey, setCardKey] = useState(0);
  // null = still loading. native = Apple Pay or Google Pay. link = Stripe Link's button (a saved card, works in in-app browsers too).
  const [wallets, setWallets] = useState<{ native: boolean; link: boolean } | null>(null);
  const [email, setEmail] = useState(p.email);
  const due = dueToday(p.intro);
  const bought = { scanId: p.scanId, plan: 'basic_year', plan_code: planCode('basic_year', due), amount_cents: due, ab_variant: p.abVariant };
  /** We already know their address: one line instead of a field, until they ask to change it. */
  const [editEmail, setEditEmail] = useState(!isEmail(p.email));
  /** Holds the card fields' space until Stripe has drawn them, so nothing below jumps. */
  const [cardReady, setCardReady] = useState(false);
  /** The withdrawal box. Always starts unticked, and no payment starts without it. */
  const [waived, setWaived] = useState(false);
  const [askWaiver, setAskWaiver] = useState(false);
  const waiver = useRef<HTMLInputElement>(null);
  /** The optional AI deep read. Always starts unticked: a paid extra is never pre-selected. */
  const [deepRead, setDeepRead] = useState(false);
  const withDeepRead = p.deepReadOffer && deepRead;
  /** Its charge has been asked for. Never again from this checkout, whatever comes back. */
  const deepReadSent = useRef(false);
  /** One payment at a time, also for two taps faster than a render. */
  const running = useRef(false);
  const payEmail = isEmail(email.trim()) ? email.trim() : p.email;
  const [app] = useState(inAppBrowser);

  // The card form is there from the start: the main button never waits for the wallet check, and a wallet that turns out
  // to be available slots in above it. Until then nothing about wallets is shown.
  const hasExpress = !!(wallets?.native || wallets?.link);
  /** Apple Pay or Google Pay is here: those buttons lead. Without them the card form leads and Link is the alternative below it. */
  const nativeFirst = !!wallets?.native;

  const express = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const fields = useRef<HTMLDivElement>(null);
  const payButton = useRef<HTMLButtonElement>(null);
  const errorBox = useRef<HTMLDivElement>(null);
  /** The Apple Pay or Google Pay sheet is open, before they approve it there. */
  const [sheet, setSheet] = useState(false);
  // Keeps the exit reminder away from a payment (ExitIntent.tsx).
  useEffect(() => {
    setPaying(sheet || busy || paid);
    return () => setPaying(false);
  }, [sheet, busy, paid]);
  // The error sits right above the pay button, where the thumb is: bring both into view together.
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => errorBox.current?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }), 50);
    return () => clearTimeout(t);
  }, [error]);

  /** A clean card form after a decline: the declined card's details are cleared and the next tap pays with what they type now. */
  function tryNewCard() {
    track('pay_retry_new_card', { code: lastCode.current, app }, p.scanId);
    trackBehavior('pay_retry_new_card', { scanId: p.scanId, code: lastCode.current, ab_variant: p.abVariant });
    setError(null);
    setCardReady(false);
    setCardKey((k) => k + 1);
    cardTouched.current = false;
    requestAnimationFrame(() => card.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  }
  /** The decline code of the last failure, for the retry event. */
  const lastCode = useRef<string | null>(null);

  /** First tap into the card fields: the same funnel step as when the form had to be opened. */
  const cardTouched = useRef(false);
  function onCardFocus() {
    if (!cardTouched.current) {
      cardTouched.current = true;
      track('card_open', {}, p.scanId);
      p.onOpened();
    }
    setTimeout(() => revealPay(fields.current, payButton.current), 350);
  }

  /** False (and the box is brought into view and highlighted, with a prompt next to it) until they have ticked it. */
  function waiverGiven(via: 'card' | 'wallet' = 'card'): boolean {
    if (waived) return true;
    setAskWaiver(true);
    track('waiver_prompt', { via, app }, p.scanId);
    waiver.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    waiver.current?.focus({ preventScroll: true });
    return false;
  }

  /** After Stripe confirmed the payment: wait for our side to grant it. Never shows a failure from here on. */
  async function waitForUnlock(purchaseId: string): Promise<'paid' | 'refunded' | 'pending'> {
    for (let i = 0; i < 15; i++) {
      try {
        const r = await fetch('/api/checkout/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ purchaseId }) }).then((x) => x.json());
        if (r.status === 'paid') return r.refunded ? 'refunded' : 'paid';
      } catch {}
      await new Promise((res) => setTimeout(res, 1500));
    }
    return 'pending';
  }

  /**
   * The ticked extra, as its own one-time payment on the card just used. Asked for once and never retried here. Whatever goes
   * wrong, the report opens: it offers the deep read again by itself while it isn't bought.
   */
  async function buyDeepRead() {
    if (deepReadSent.current) return;
    deepReadSent.current = true;
    try {
      const request = fetch('/api/upsell', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scanId: p.scanId, kind: 'deep_read' }),
        keepalive: true,
      }).then((r) => r.json());
      // A slow answer must not hold back the report.
      const data = await Promise.race([request, new Promise<null>((res) => setTimeout(() => res(null), 15_000))]);
      if (data?.status !== 'requires_action' || !data.clientSecret || !stripe) return;
      // The bank wants to check this payment too.
      const { error } = await stripe.confirmPayment({
        clientSecret: data.clientSecret,
        confirmParams: { return_url: `${location.origin}/s/${p.scanId}/report?purchase=${data.purchaseId}` },
        redirect: 'if_required',
      });
      if (!error) await waitForUnlock(data.purchaseId);
    } catch {}
  }

  /**
   * true = paid now; false = nothing was charged (a wallet sheet shows "failed", the card form opens);
   * 'processing' = an earlier payment is being finished (nothing charged now; the page shows "unlocking").
   */
  async function pay(opts: { walletEmail?: string } = {}): Promise<boolean | 'processing'> {
    if (!stripe || !elements || running.current || !waived) return false;
    running.current = true;
    const wallet = opts.walletEmail !== undefined;
    setBusy(true);
    setError(null);
    const extra = withDeepRead; // as ticked when they paid
    track('cta_tap', { cta: 'pay', plan: 'basic_year', amount: due, deep_read: extra, method: wallet ? 'wallet' : 'card', app }, p.scanId);
    p.onOpened();
    adEvent('AddPaymentInfo', { scanId: p.scanId, value: due, currency: YEARLY.currency });
    trackBehavior('checkout_started', { ...bought, method: wallet ? 'wallet' : 'card' });
    let purchaseId: string;
    try {
      const { error: submitError } = await elements.submit();
      if (submitError) throw submitError;
      const res = await fetch('/api/checkout/intent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scanId: p.scanId, consent: true, consentText: p.terms, withdrawalWaived: waived, email: opts.walletEmail || payEmail, ...(p.intro ? { coupon: FIRST50.coupon } : {}) }),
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
      if (data.offerUnavailable) p.onOfferGone(); // the price on screen goes back to the flat one before they can tap again
      if (!res.ok) throw new Error(data.error ?? 'Payment could not start');
      // Never confirm an amount different from the one shown above the button.
      if (data.amount !== due) throw new Error('The price changed. Refresh the page and try again.');
      purchaseId = data.purchaseId;

      const { error: confirmError, paymentIntent } = await stripe.confirmPayment({
        elements,
        clientSecret: data.clientSecret,
        confirmParams: {
          return_url: `${location.origin}/s/${p.scanId}/report?purchase=${data.purchaseId}&new=1`,
          ...(!wallet ? { payment_method_data: { billing_details: { email: payEmail } } } : {}),
        },
        redirect: 'if_required',
      });
      if (confirmError) throw confirmError;
      // No error isn't the same as paid: a bank check that was closed, or a payment that still needs something, comes back here.
      if (paymentIntent && !['succeeded', 'processing'].includes(paymentIntent.status)) {
        if (paymentIntent.status === 'requires_action') {
          track('checkout_3ds_incomplete', { method: wallet ? 'wallet' : 'card', app }, p.scanId);
          trackBehavior('checkout_3ds_incomplete', { ...bought, method: wallet ? 'wallet' : 'card' });
          throw Object.assign(new Error('Your bank requires a verification step that wasn’t completed. Tap Pay again or try a different card.'), { code: 'requires_action', newCard: true });
        }
        throw Object.assign(new Error('Payment wasn’t completed. Please check your card or try a different card.'), { code: paymentIntent.status, newCard: true });
      }
    } catch (e) {
      // Nothing was charged. Both forms stay mounted, so everything they typed is still there: fix the CVC, tap again.
      // The next tap reuses this same payment when it still can (api/checkout/intent), so a retry never adds a second subscription.
      const f = paymentFailure(e);
      const newCard = !wallet && (f.newCard || (e as { newCard?: boolean })?.newCard === true);
      lastCode.current = f.code;
      setError({ message: f.message, newCard, offer: wallet ? 'card' : f.offerOther && hasExpress ? 'wallet' : undefined });
      track('checkout_error', { message: f.message.slice(0, 120), code: f.code, method: wallet ? 'wallet' : 'card', app }, p.scanId);
      running.current = false;
      setBusy(false);
      return false;
    }

    // The payment went through. From here: no error messages, no second pay button.
    setPaid(true);
    const result = await waitForUnlock(purchaseId);
    if (result !== 'pending') {
      adEvent('Purchase', { scanId: p.scanId, value: due, currency: YEARLY.currency, eventId: purchaseId, serverSide: false });
      trackBehaviorOnce(`paid_${purchaseId}`, 'checkout_completed', { ...bought, purchase_id: purchaseId });
    }
    // Only once the purchase is granted (an old purchase may still report itself as refunded).
    if (extra && result === 'paid') await buyDeepRead();
    // The report page finishes the job if we're still waiting (it shows "unlocking…" and refreshes).
    p.onFinish(`/s/${p.scanId}/report?purchase=${purchaseId}&new=1`);
    return true;
  }

  if (paid)
    return (
      <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 py-6 text-center">
        <Spinner className="h-6 w-6 text-silver" />
        <p className="mt-2 font-display text-[28px] leading-tight">Payment received. Running your deep scan…</p>
        <p className="text-[14px] text-mute">Archives, forums and images take up to a minute. Your report opens by itself.</p>
      </div>
    );

  const waiverBox = (
    <Waiver
      ref={waiver}
      checked={waived}
      missing={askWaiver && !waived}
      onSeen={() => {
        track('consent_view', { kind: 'withdrawal', app }, p.scanId);
        trackBehavior('consent_view', { scanId: p.scanId, ab_variant: p.abVariant });
      }}
      onChange={(on) => {
        setWaived(on);
        if (on) setAskWaiver(false);
        track('consent_tick', { kind: 'withdrawal', on }, p.scanId);
        trackBehavior('consent_tick', { scanId: p.scanId, on, ab_variant: p.abVariant });
      }}
    />
  );

  return (
    <div>
      <OrderSummary deepRead={withDeepRead} intro={p.intro} />

      {p.deepReadOffer && (
        <label className="sheet-row flex min-h-12 cursor-pointer items-start gap-3.5 text-[15px] leading-snug">
          <input
            type="checkbox"
            checked={deepRead}
            onChange={(e) => {
              setDeepRead(e.target.checked);
              track('paywall_bump', { kind: 'deep_read', on: e.target.checked }, p.scanId);
            }}
            className="mt-px h-5 w-5 shrink-0 accent-ink"
          />
          <span className="min-w-0">
            <span className="block text-ink">Add the AI deep read — {DEEP_READ_PRICE} (one-time)</span>
            <span className="mt-1 block text-[13px] text-mute">Optional — you can add or remove it anytime.</span>
          </span>
        </label>
      )}

      {/* The pay step: the consent box first (it applies to every way to pay), then Apple Pay / Google Pay when this browser has
          them, else straight to the card form and its pay button, with Link below as the alternative. One screen on a 390x844
          phone, and where every unlock tap scrolls to. Reordered with CSS only, so no Stripe field is ever remounted. */}
      <div id={PAY_STEP_ID} className="flex scroll-mt-[64px] flex-col">
      <div className="order-0 mt-4">{waiverBox}</div>

      <div ref={express} className={`scroll-mt-20 ${nativeFirst ? 'order-2 mt-4' : 'order-6'}`}>
        <ExpressCheckoutElement
          options={{
            buttonHeight: 52,
            buttonType: { applePay: 'subscribe', googlePay: 'subscribe' },
            buttonTheme: { applePay: 'white', googlePay: 'white' },
            layout: { maxColumns: 1, maxRows: 3 },
            emailRequired: true,
            billingAddressRequired: false,
            business: { name: BRAND }, // the account's public name is another product's
            // Link: a saved card in one tap, also inside Facebook's and Instagram's browsers where Apple Pay and Google Pay don't run.
            paymentMethods: { link: 'auto', amazonPay: 'never', paypal: 'never', klarna: 'never' },
          }}
          onLoadError={() => {
            setWallets({ native: false, link: false });
            p.onWallet('card');
            track('wallets', { native: false, link: false, app, error: true }, p.scanId);
          }}
          onReady={(e) => {
            const m = e.availablePaymentMethods;
            const native = !!(m?.applePay || m?.googlePay);
            setWallets({ native, link: !!m?.link });
            p.onWallet(m?.applePay ? 'apple' : m?.googlePay ? 'google' : 'card');
            track('wallets', { native, applePay: !!m?.applePay, googlePay: !!m?.googlePay, link: !!m?.link, app }, p.scanId);
          }}
          onClick={({ resolve, reject }) => {
            setError(null);
            if (!waiverGiven('wallet')) return reject();
            setSheet(true);
            p.onOpened();
            trackBehavior('unlock_cta_clicked', { scanId: p.scanId, surface: 'wallet_button', ab_variant: p.abVariant });
            resolve({ applePay: applePayYearly(p.terms, p.intro) });
          }}
          onCancel={() => {
            setSheet(false);
            p.onWalletCancel();
          }}
          onConfirm={async (event) => {
            const ok = await pay({ walletEmail: event.billingDetails?.email ?? '' });
            if (ok !== true) event.paymentFailed({ reason: 'fail' });
            setSheet(false);
          }}
        />
      </div>

      {/* A wallet button is a pay button too, so it carries its own one-line price. The full terms are under the main button. */}
      {hasExpress && <p className={`mt-2.5 text-[13px] leading-snug text-silver ${nativeFirst ? 'order-3' : 'order-7'}`}>{p.intro ? INTRO_PRICE_LINE : PRICE_LINE}{withDeepRead && `. ${DEEP_READ_TERMS}`}</p>}

      {hasExpress && (
        <div className={`my-5 flex items-center gap-3 text-[13px] text-mute ${nativeFirst ? 'order-4' : 'order-5'}`} role="separator" aria-label={nativeFirst ? 'or pay with card' : 'or pay with Link'}>
          <span className="h-px flex-1 bg-line" />
          {nativeFirst ? 'or pay with card' : 'or pay with Link'}
          <span className="h-px flex-1 bg-line" />
        </div>
      )}

        <div ref={card} className={`scroll-mt-20 ${nativeFirst ? 'order-5' : 'order-1 mt-4'}`}>
          {editEmail ? (
            <div className="mb-3">
              <label htmlFor="checkout-email" className="mb-1.5 block text-[14px] text-mute">Email</label>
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
            <p className="mb-3 flex min-h-11 items-center gap-2.5">
              <IconCheck size={14} className="shrink-0 text-silver" />
              <span className="num min-w-0 flex-1 truncate text-[14px] text-silver">{p.email}</span>
              <button type="button" onClick={() => setEditEmail(true)} className="h-11 shrink-0 pl-3 text-[14px] text-mute underline underline-offset-2 hover:text-ink">
                Change
              </button>
            </p>
          )}
          <div ref={fields} id={CARD_FIELDS_ID} className="relative">
          {/* Drawn at once, while Stripe mounts its fields underneath (invisible, but laid out, so they load and measure normally). */}
          {!cardReady && <FieldsSkeleton />}
          <div className={cardReady ? undefined : 'pointer-events-none absolute inset-x-0 top-0 opacity-0'} aria-hidden={!cardReady || undefined}>
          {/* Email is ours, and a billing address is only asked for when the payment can't work without it. Wallets and Link have their own buttons above.
              Stripe's own renewal sentence for cards is off: it would sit above the button, and <Terms> below says it in full.
              Keyed by cardKey: "Try a different card" mounts a fresh, empty one. */}
          <PaymentElement
            key={cardKey}
            options={{ layout: 'tabs', terms: { card: 'never' }, wallets: { applePay: 'never', googlePay: 'never', link: 'never' }, defaultValues: { billingDetails: { email: p.email } }, fields: { billingDetails: { email: 'never', address: 'if_required' } } }}
            onFocus={onCardFocus}
            onReady={() => {
              setCardReady(true);
              p.onReady();
            }}
            onLoadError={(e) => p.onLoadFailed(e.error?.message)}
          />
          </div>
          </div>

          {/* What went wrong, right above the pay button where the eye and thumb are, with the way out next to it. */}
          {error && (
            <div ref={errorBox} className="mt-4 scroll-my-24 border-l-2 border-warn-ink bg-warn/10 py-3 pl-4 pr-3 text-[15px] leading-snug text-warn-ink" role="alert">
              <p>{error.message}</p>
              {error.newCard && (
                <button type="button" onClick={tryNewCard} className="btn-ghost mt-3 min-h-12! text-[15px]! font-medium text-ink!">
                  Try a different card
                </button>
              )}
              {error.offer && (
                <button
                  type="button"
                  onClick={() => {
                    track('pay_other_method', { to: error.offer }, p.scanId);
                    (error.offer === 'wallet' ? express : card).current?.scrollIntoView({ block: 'start' });
                  }}
                  className="mt-1 h-11 font-medium text-ink underline underline-offset-2"
                >
                  {error.offer === 'wallet' ? (wallets?.native ? 'Use Apple Pay, Google Pay or Link instead' : 'Use Link instead') : 'Pay with a card instead'}
                </button>
              )}
            </div>
          )}

          <button
            ref={payButton}
            onClick={() => {
              if (!isEmail(payEmail)) return setError({ message: 'Add your email. It is how you sign back in to your report.' });
              if (!waiverGiven('card')) return;
              trackBehavior('unlock_cta_clicked', { scanId: p.scanId, surface: 'pay_button', ab_variant: p.abVariant });
              pay();
            }}
            disabled={busy || !stripe}
            className="btn-primary btn-danger mt-4 min-h-[60px]! gap-1.5! px-2! text-[clamp(14px,4.1vw,17px)]! leading-tight"
          >
            {busy ? <Spinner /> : <><IconLock size={18} /> Unlock my report — {withDeepRead ? withDeepReadPrice(p.intro) : money(due, YEARLY.currency)}</>}
          </button>
          <Terms text={p.terms} intro={p.intro} />
          {withDeepRead && <p className="mt-2 text-[13px] leading-relaxed text-mute">{DEEP_READ_TERMS}</p>}
        </div>
      </div>
      {/* In Facebook / Instagram / TikTok: a small way out to the real browser, below the form. Never in front of it. */}
      <InAppHint scanId={p.scanId} />
      <p className="mt-3 text-[13px] leading-relaxed text-mute">{isEmail(p.name) ? 'Any card or wallet works. Only unlock a report for an email address that is yours.' : 'Any card or wallet works. Only unlock a report about yourself.'}</p>
    </div>
  );
}

/** What is bought and what is charged now, before any way to pay. */
const BROWSER: Record<Os, string> = { ios: 'Safari', android: 'Chrome', other: 'Safari/Chrome' };
/** The ad's values that travel with the handoff link, so the paid visit is still credited to its ad. */
const KEEP_PARAMS = /^(utm_[a-z]+|intent)$/;

/**
 * Inside Facebook / Instagram / TikTok: Apple Pay, Google Pay and saved cards often don't work there. Offers the real browser,
 * with a signed link (api/scans/[id]/handoff → /r/<token>) because that browser has none of this one's cookies and a plain
 * results link would not open there. Only a small link under the form: it never covers, precedes or replaces it.
 */
function InAppHint({ scanId }: { scanId: string }) {
  // Read after mount: the server render has no user agent, and the first client render must match it.
  const [env, setEnv] = useState<{ app: InApp; os: Os } | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null);

  useEffect(() => {
    const app = inAppBrowser();
    if (!app) return;
    const os = platform();
    setEnv({ app, os });
    // Once per scan, also across reloads.
    const k = `mirror_once_inapp_detected_${scanId}`;
    let seen = false;
    try {
      seen = !!localStorage.getItem(k);
      localStorage.setItem(k, '1');
    } catch {}
    if (!seen) {
      track('inapp_detected', { app, os }, scanId);
      trackBehavior('inapp_detected', { scanId, app, os });
    }

    const keep = new URLSearchParams();
    new URLSearchParams(location.search).forEach((v, key) => KEEP_PARAMS.test(key) && keep.set(key, v));
    keep.set('from', 'inapp');
    keep.set('pay', '1');
    let live = true;
    fetch(`/api/scans/${scanId}/handoff`, { method: 'POST' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { path?: string } | null) => {
        if (live && d?.path?.startsWith('/r/')) setTarget(`${location.origin}${d.path}?${keep}`);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [scanId]);

  if (!env) return null;
  const browser = BROWSER[env.os];
  // iOS 17+ opens x-safari-https:// links in Safari; Android opens an intent:// link in Chrome, or the plain link if it can't.
  const bare = target?.replace(/^https?:\/\//, '');
  const openHref = !target || !bare ? null
    : env.os === 'ios' ? `x-safari-https://${bare}`
    : env.os === 'android' ? `intent://${bare}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(target)};end`
    : null;
  const clicked = (action: 'open' | 'copy') => {
    track('inapp_open_browser_click', { app: env.app, os: env.os, action }, scanId);
    trackBehavior('inapp_open_browser_click', { scanId, app: env.app, os: env.os, action });
  };

  async function copy() {
    if (!target) return;
    clicked('copy');
    try {
      await navigator.clipboard.writeText(target);
      setCopied('ok');
    } catch {
      // Some in-app browsers block the clipboard API: the old way still works there.
      const t = document.createElement('textarea');
      t.value = target;
      t.setAttribute('readonly', '');
      t.style.position = 'fixed';
      t.style.opacity = '0';
      document.body.appendChild(t);
      t.select();
      const ok = (() => {
        try {
          return document.execCommand('copy');
        } catch {
          return false;
        }
      })();
      t.remove();
      setCopied(ok ? 'ok' : 'failed');
    }
  }

  // One small line under the form: card payment works here, so the way out is secondary and never in front of the fields.
  return (
    <div className="mt-4 text-[13px] leading-snug text-mute" role="note">
      <p className="flex flex-wrap items-center gap-x-1">
        <span>Prefer {browser}?</span>
        {openHref && (
          <a href={openHref} onClick={() => clicked('open')} className="inline-flex min-h-11 items-center px-1 text-silver underline underline-offset-2 hover:text-ink">
            Open in {browser}
          </a>
        )}
        {openHref && <span aria-hidden>·</span>}
        <button type="button" onClick={copy} disabled={!target} className="inline-flex min-h-11 items-center px-1 text-silver underline underline-offset-2 hover:text-ink disabled:opacity-50">
          Copy link
        </button>
      </p>
      <p className="text-[12px]" aria-live="polite">
        {copied === 'ok' ? `Copied — paste in ${browser}.` : copied === 'failed' ? 'Couldn’t copy here. Card payment above works in this browser too.' : null}
      </p>
    </div>
  );
}

function OrderSummary({ deepRead, intro }: { deepRead: boolean; intro: boolean }) {
  return (
    <section aria-label="Order summary" className="sheet-row pt-5! text-[15px] leading-snug">
      <p className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 text-ink">Full report, 1 year</span>
        <span className="num shrink-0 text-[17px] font-medium text-ink">{intro ? INTRO_PRICE : PRICE}<span className="font-sans text-[15px] font-normal tracking-normal text-silver"> today</span></span>
      </p>
      <p className="mt-1 text-[13px] text-mute">{intro ? `First year ${INTRO_PRICE}. Then ${YEARLY_PRICE} at every renewal.` : `Flat ${YEARLY_PRICE}. Same price at every renewal.`}</p>
      {deepRead && (
        <>
          <p className="mt-2.5 flex items-baseline justify-between gap-3">
            <span className="min-w-0 text-silver">AI deep read, one-time</span>
            <span className="num shrink-0 text-ink">{DEEP_READ_PRICE}</span>
          </p>
          <p className="mt-2.5 flex items-baseline justify-between gap-3">
            <span className="min-w-0 text-silver">Total</span>
            <span className="num shrink-0 text-[17px] font-medium text-ink">{withDeepReadPrice(intro)}<span className="font-sans text-[15px] font-normal tracking-normal text-silver"> today</span></span>
          </p>
        </>
      )}
    </section>
  );
}

/**
 * The consent step, directly above the card form: the required withdrawal box (its own tick, never pre-ticked; the whole row is
 * a large tap target with a clearly drawn square) and one trust line. The price and renewal terms sit on and under the pay button,
 * on the same screen.
 */
function Waiver({ ref, checked, missing, onSeen, onChange }: { ref: React.Ref<HTMLInputElement>; checked: boolean; missing: boolean; /** first time on screen */ onSeen: () => void; onChange: (on: boolean) => void }) {
  const hint = useId();
  const box = useRef<HTMLDivElement>(null);
  const seen = useRef(false);
  useEffect(() => {
    const el = box.current;
    if (!el || seen.current) return;
    const o = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting) || seen.current) return;
      seen.current = true;
      o.disconnect();
      onSeen();
    }, { threshold: 0.6 });
    o.observe(el);
    return () => o.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div ref={box}>
    {/* The whole box is the tap target. Highlighted, with the prompt right under the tick, when a pay button was tapped without it. */}
    <div className={`scroll-my-24 rounded-[3px] border transition-colors ${missing ? 'border-warn-ink bg-warn/10 ring-2 ring-warn-ink/40' : checked ? 'border-ink/50 bg-surface-2/60' : 'border-line-strong bg-surface-2/30'}`}>
      <label className="flex min-h-16 cursor-pointer items-center gap-4 px-4 py-3.5 text-[15px] leading-snug text-ink">
        <span className="relative flex h-8 w-8 shrink-0 items-center justify-center">
          <input
            ref={ref}
            type="checkbox"
            required
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            aria-invalid={missing}
            aria-describedby={missing ? hint : undefined}
            className="peer absolute inset-0 h-8 w-8 cursor-pointer appearance-none rounded-[4px] border-2 border-silver bg-bg transition-colors checked:border-ink checked:bg-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          />
          <IconCheck size={22} className="pointer-events-none relative text-accent-ink opacity-0 peer-checked:opacity-100" />
        </span>
        <span className="min-w-0">{WITHDRAWAL_WAIVER}</span>
      </label>
      {missing && (
        <p id={hint} role="alert" className="px-4 pb-3.5 pl-16 text-[14px] font-medium leading-snug text-warn-ink">
          ↑ Tick this box first, then tap pay again. Nothing has been charged.
        </p>
      )}
      <p className="flex items-center gap-2 border-t border-line px-4 py-2.5 text-[13px] leading-snug text-silver">
        <IconLock size={14} className="shrink-0" /> {TRUST_LINE}
      </p>
    </div>
    </div>
  );
}

/** Card number, expiry and CVC, country: the shape of Stripe's card fields while they mount. */
function FieldsSkeleton({ className = '' }: { className?: string }) {
  const field = 'mt-2 h-[44px] rounded-[3px] border border-line-strong bg-surface-2/40 motion-safe:animate-pulse';
  const label = 'h-3.5 w-24 rounded-sm bg-surface-2';
  return (
    <div className={`grid gap-3 pb-1 ${className}`} aria-hidden>
      <div><div className={label} /><div className={field} /></div>
      <div className="grid grid-cols-2 gap-3">
        <div><div className={label} /><div className={field} /></div>
        <div><div className={label} /><div className={field} /></div>
      </div>
      <div><div className={label} /><div className={field} /></div>
    </div>
  );
}

/** The renewal line, then the clickwrap terms paying accepts: always in full, directly under the main pay button. */
function Terms({ text, intro }: { text: string; intro: boolean }) {
  return (
    <>
      <p className="mt-4 text-[15px] font-medium leading-snug text-ink">{intro ? `${INTRO_PRICE} first year, then ${YEARLY_PRICE}. Cancel anytime.` : `${YEARLY_PRICE}, flat. Cancel anytime.`}</p>
      <p className="mt-2 text-[13px] leading-relaxed text-mute">{text}</p>
    </>
  );
}

/** Desktop's way down to the checkout (phones have the sticky bar). */
export function InlineUnlock({ total, low, className = '' }: { total: number; low: boolean; className?: string }) {
  return (
    <button onClick={() => openCheckout({})} className={`btn-primary ${className}`}>
      <IconLock size={16} /> {low ? 'Run Deep Archive & Image Scan' : `Reveal all ${total} findings`}
    </button>
  );
}
