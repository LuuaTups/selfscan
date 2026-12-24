'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { loadStripe, type StripeElementsOptions } from '@stripe/stripe-js';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { track } from '@/components/track';
import { trackBehavior, trackBehaviorOnce } from '@/lib/analytics-client';
import { Spinner } from '@/components/ui';
import { IconCheck, IconLock } from '@/components/icons';
import { BRAND } from '@/lib/config';

const STRIPE_KEY = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
let stripeJs: ReturnType<typeof loadStripe> | null = null;
/** Loaded on the first tap, not with the report: the report they paid for comes first. Never rejects. */
const getStripe = () => (stripeJs ??= STRIPE_KEY ? loadStripe(STRIPE_KEY).catch(() => null) : Promise.resolve(null));

/** Both pipelines: the server events (/api/track) and the first-party analytics (/api/analytics/event). */
function emit(name: 'upsell_view' | 'upsell_click' | 'upsell_skip' | 'upsell_checkout_ready' | 'upsell_paid', scanId: string, props: Record<string, unknown> = {}) {
  const meta = { kind: 'removal_pack', ...props };
  track(name, meta, scanId);
  if (name === 'upsell_paid') trackBehaviorOnce(`removal_pack_paid_${props.purchase_id ?? scanId}`, name, { scanId, ...meta });
  else trackBehavior(name, { scanId, ...meta });
}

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
    fontFamily: 'system-ui, sans-serif',
    fontSizeBase: '16px',
  },
  rules: {
    '.Input': { border: '1px solid rgba(236, 238, 242, 0.18)', boxShadow: 'none' },
    '.Tab': { border: '1px solid rgba(236, 238, 242, 0.18)', boxShadow: 'none' },
    '.Label': { color: '#8B92A0', fontSize: '14px' },
  },
};

type SavedCard = { brand: string; last4: string; paymentMethodId: string };
type Started = { purchaseId: string; clientSecret: string; savedCard: SavedCard | null };

type Props = {
  scanId: string;
  /** Real checklist items the pack would have (lib/removal-pack.ts). */
  items: number;
  brokers: number;
  price: string;
  /** Straight from the unlock. */
  fresh: boolean;
};

const skipKey = (scanId: string) => `mirror_pack_skip_${scanId}`;
const brandName = (b: string) => ({ visa: 'Visa', mastercard: 'Mastercard', amex: 'Amex', discover: 'Discover', jcb: 'JCB', diners: 'Diners', unionpay: 'UnionPay' })[b] ?? 'Card';

/** After a payment Stripe reports as done: settle it, then open the pack. The webhook may be settling it at the same moment. */
async function confirmPaid(purchaseId: string): Promise<boolean> {
  for (let i = 0; i < 8; i++) {
    const r = await fetch('/api/upsell/removal-pack/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ purchaseId }) })
      .then((x) => x.json())
      .catch(() => null);
    if (r?.status === 'paid') return true;
    await new Promise((res) => setTimeout(res, 1500));
  }
  return false;
}

/**
 * The $9.99 DIY Removal Pack offer, a card near the top of the unlocked report. Never a modal and never in the way of the report:
 * "Skip for now" folds it into one line. Nothing is charged without a tap on a button that shows the price.
 */
export function RemovalPackOffer(p: Props) {
  const router = useRouter();
  const [folded, setFolded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [started, setStarted] = useState<Started | null>(null);
  const [useOther, setUseOther] = useState(false);
  const [paid, setPaid] = useState(false);
  const viewed = useRef(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(skipKey(p.scanId)) === '1') setFolded(true);
    } catch {}
    if (!viewed.current) {
      viewed.current = true;
      emit('upsell_view', p.scanId, { items: p.items, fresh: p.fresh });
    }
  }, [p.scanId, p.items, p.fresh]);

  function skip() {
    if (busy) return;
    emit('upsell_skip', p.scanId);
    setFolded(true);
    setStarted(null);
    try {
      sessionStorage.setItem(skipKey(p.scanId), '1');
    } catch {}
  }

  async function start() {
    if (busy) return;
    setBusy(true);
    setError(null);
    emit('upsell_click', p.scanId);
    try {
      const res = await fetch('/api/upsell/removal-pack', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scanId: p.scanId }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? 'Could not start the payment');
      if (data.alreadyOwned) return void router.refresh();
      setStarted({ purchaseId: data.purchaseId, clientSecret: data.clientSecret, savedCard: data.savedCard ?? null });
      setUseOther(!data.savedCard);
      void getStripe();
      if (data.savedCard) emit('upsell_checkout_ready', p.scanId, { method: 'saved_card' });
    } catch (e: any) {
      setError(e?.message ?? 'Could not start the payment');
    } finally {
      setBusy(false);
    }
  }

  async function onPaid(purchaseId: string) {
    setPaid(true);
    emit('upsell_paid', p.scanId, { purchase_id: purchaseId, amount_cents: 999 });
    await confirmPaid(purchaseId);
    router.refresh();
  }

  /** Saved card, on-session, one explicit tap. confirmCardPayment runs 3-D Secure when the bank asks for it. */
  async function paySaved() {
    if (!started?.savedCard || busy) return;
    setBusy(true);
    setError(null);
    try {
      const stripe = await getStripe();
      if (!stripe) throw new Error('The payment form could not load. Check your connection and try again.');
      const r = await stripe.confirmCardPayment(started.clientSecret, { payment_method: started.savedCard.paymentMethodId });
      if (r.error) throw new Error(r.error.message ?? 'Payment failed');
      if (r.paymentIntent?.status === 'succeeded' || r.paymentIntent?.status === 'processing') await onPaid(started.purchaseId);
    } catch (e: any) {
      setError(e?.message ?? 'Payment failed');
    } finally {
      setBusy(false);
    }
  }

  const n = p.items;
  const headline =
    n === 0
      ? 'Nothing to remove in this scan.'
      : `We found ${n} ${n === 1 ? 'listing' : 'listings'} you can remove.`;

  if (folded) {
    return (
      <div className="card mt-5 flex items-center justify-between gap-3 px-4 py-3 text-[14px] print:hidden">
        <span className="min-w-0 text-mute">
          Removal Pack · <span className="text-silver">{n} {n === 1 ? 'item' : 'items'}</span> · {p.price} once
        </span>
        <button type="button" onClick={() => setFolded(false)} className="shrink-0 text-silver underline underline-offset-2 hover:text-white">
          Show
        </button>
      </div>
    );
  }

  return (
    <section
      aria-labelledby="pack-offer-title"
      className={`card mt-5 overflow-hidden p-5 sm:p-6 print:hidden ${p.fresh ? 'animate-rise border-line-strong shadow-[0_0_0_1px_rgba(236,238,242,0.08),0_18px_50px_-20px_rgba(91,185,140,0.35)]' : ''}`}
    >
      <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-positive-ink">Removal Pack</p>
      <h2 id="pack-offer-title" className="mt-2 font-display text-[28px] leading-[1.08] text-balance sm:text-[32px]">{headline}</h2>
      <p className="mt-2.5 text-[15px] leading-relaxed text-mute">
        {n > 0 ? (
          <>Get your Removal Pack with the exact links and prefilled letters for each one{p.brokers > 0 ? `, including ${p.brokers} data-broker ${p.brokers === 1 ? 'listing' : 'listings'}` : ''}.</>
        ) : (
          <>The pack is built only from what your scan found, so there is nothing in it for you right now.</>
        )}
      </p>
      {n > 0 && (
        <ul className="mt-4 grid gap-2 text-[14px] leading-snug text-silver">
          {[
            `A checklist of all ${n} with the official opt-out page, exact steps and how long each takes`,
            '5 request letters (GDPR, CCPA, data broker, Google, Wayback Machine), filled in with your details and URLs',
            'A PDF of the whole pack, and a re-scan to check what’s gone',
          ].map((t) => (
            <li key={t} className="flex gap-2.5">
              <IconCheck size={16} className="mt-0.5 shrink-0 text-positive-ink" />
              {t}
            </li>
          ))}
        </ul>
      )}

      {paid ? (
        <p className="mt-5 flex items-center gap-2 text-[15px] text-positive-ink" role="status">
          <Spinner className="h-4 w-4" /> Paid. Opening your pack…
        </p>
      ) : n === 0 ? null : !started ? (
        <button type="button" onClick={start} disabled={busy} className="btn-primary mt-5">
          {busy ? <Spinner /> : `Get my Removal Pack · ${p.price}`}
        </button>
      ) : started.savedCard && !useOther ? (
        <div className="mt-5">
          <button type="button" onClick={paySaved} disabled={busy} className="btn-primary">
            {busy ? <Spinner /> : `Pay ${p.price} with ${brandName(started.savedCard.brand)} •••• ${started.savedCard.last4}`}
          </button>
          <button type="button" onClick={() => setUseOther(true)} disabled={busy} className="mt-2 min-h-11 w-full text-[14px] text-mute underline underline-offset-2 disabled:opacity-50">
            Use another payment method
          </button>
        </div>
      ) : (
        <PackCheckout scanId={p.scanId} started={started} price={p.price} onPaid={onPaid} />
      )}

      {error && (
        <p className="mt-2 text-center text-sm text-danger-ink" role="alert">
          {error}
        </p>
      )}
      <p className="mt-3 flex gap-2 text-[13px] leading-snug text-silver">
        <IconLock size={14} className="mt-0.5 shrink-0 text-mute" />
        <span>
          One-time {p.price}. No subscription, nothing renews. Do-it-yourself: {BRAND} doesn&apos;t submit removals for you, you send each request with the links and letters in the pack. Non-refundable, except where the law requires a refund.
        </span>
      </p>
      <button type="button" onClick={skip} disabled={busy || paid} className="mt-1 min-h-11 w-full py-2 text-sm text-mute underline underline-offset-2 disabled:opacity-50">
        Skip for now
      </button>
    </section>
  );
}

function PackCheckout({ scanId, started, price, onPaid }: { scanId: string; started: Started; price: string; onPaid: (purchaseId: string) => Promise<void> }) {
  const options = useMemo<StripeElementsOptions>(() => ({ clientSecret: started.clientSecret, appearance: APPEARANCE }), [started.clientSecret]);
  return (
    <div className="mt-5">
      <Elements stripe={getStripe()} options={options}>
        <PackForm scanId={scanId} purchaseId={started.purchaseId} price={price} onPaid={onPaid} />
      </Elements>
    </div>
  );
}

function PackForm({ scanId, purchaseId, price, onPaid }: { scanId: string; purchaseId: string; price: string; onPaid: (purchaseId: string) => Promise<void> }) {
  const stripe = useStripe();
  const elements = useElements();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements || busy) return;
    setBusy(true);
    setError(null);
    const r = await stripe.confirmPayment({
      elements,
      redirect: 'if_required',
      // Only for methods that must leave the page (a bank's 3-D Secure page, some wallets): back to the report, which settles it.
      confirmParams: { return_url: `${location.origin}/s/${scanId}/report?purchase=${purchaseId}` },
    });
    if (r.error) {
      setError(r.error.message ?? 'Payment failed');
      setBusy(false);
      return;
    }
    if (r.paymentIntent?.status === 'succeeded' || r.paymentIntent?.status === 'processing') await onPaid(purchaseId);
    setBusy(false);
  }

  return (
    <form onSubmit={pay}>
      <PaymentElement
        options={{ layout: 'tabs', wallets: { applePay: 'auto', googlePay: 'auto' } }}
        onReady={() => {
          setReady(true);
          emit('upsell_checkout_ready', scanId, { method: 'payment_element' });
        }}
        onLoadError={() => setError('The payment form could not load. Check your connection and try again.')}
      />
      <button type="submit" disabled={!stripe || !ready || busy} className="btn-primary mt-4">
        {busy ? <Spinner /> : `Pay ${price}`}
      </button>
      {error && (
        <p className="mt-2 text-center text-sm text-danger-ink" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
