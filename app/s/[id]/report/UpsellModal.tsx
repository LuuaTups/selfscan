'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { track } from '@/components/track';
import { Spinner } from '@/components/ui';
import { IconEye, IconTrash } from '@/components/icons';

type Kind = 'deep_read' | 'removal';

async function buyAddOn(scanId: string, kind: Kind) {
  const res = await fetch('/api/upsell', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scanId, kind }) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Could not start');
  if (data.status === 'requires_action' && data.clientSecret) {
    // Card needs 3-D Secure.
    const stripe = await loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!);
    const r = await stripe!.confirmPayment({ clientSecret: data.clientSecret, confirmParams: { return_url: `${location.origin}/s/${scanId}/report?purchase=${data.purchaseId}` }, redirect: 'if_required' });
    if (r.error) throw new Error(r.error.message);
    await fetch('/api/checkout/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ purchaseId: data.purchaseId }) });
  }
}

/** After the report opens. */
const DELAY_MS = 800;

const shownKey = (k: Kind) => `mirror_offer_${k}`;
/** For browsers that block storage: then once per page load. */
const shownHere = new Set<Kind>();

function alreadyShown(k: Kind): boolean {
  if (shownHere.has(k)) return true;
  try {
    return sessionStorage.getItem(shownKey(k)) === '1';
  } catch {
    return false;
  }
}

function markShown(k: Kind) {
  shownHere.add(k);
  try {
    sessionStorage.setItem(shownKey(k), '1');
  } catch {}
}

type OffersProps = {
  scanId: string;
  /** Straight from the payment. */
  fresh: boolean;
  /** Still unbought, and it would have something to work on (page.tsx). */
  deepRead: boolean;
  removal: boolean;
  /** Listings the removal covers. */
  brokers: number;
  deepReadPrice: string;
  removalPrice: string;
};

/**
 * Two one-time offers on the saved card, one after the other: the deep read, and once that is turned down (or was already bought) the removal.
 * Each at most once per session. Only a tap on the button with the price buys; closing in any way never does.
 */
export function PostPurchaseOffers(p: OffersProps) {
  const router = useRouter();
  // Fixed at mount: the URL loses ?new=1 (UnlockReveal.tsx) and a later refresh must not reopen or drop an offer.
  const [first] = useState<Kind | null>(!p.fresh ? null : p.deepRead ? 'deep_read' : p.removal ? 'removal' : null);
  const [open, setOpen] = useState<Kind | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  function show(kind: Kind | null) {
    setError(null);
    if (!kind || alreadyShown(kind)) return setOpen(null);
    markShown(kind);
    setOpen(kind);
    track('upsell_view', { kind }, p.scanId);
  }

  useEffect(() => {
    if (!first) return;
    const t = setTimeout(() => show(first === 'deep_read' && alreadyShown(first) && p.removal ? 'removal' : first), DELAY_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first]);

  function dismiss() {
    if (!open || busy) return; // a charge that is under way can't be taken back by closing
    track('upsell_decline', { kind: open }, p.scanId);
    show(open === 'deep_read' && p.removal ? 'removal' : null);
  }

  async function accept() {
    if (!open || busy) return;
    setBusy(true);
    setError(null);
    try {
      await buyAddOn(p.scanId, open);
      setOpen(null);
      router.refresh();
    } catch (e: any) {
      setError(e?.message ?? 'Payment failed');
    }
    setBusy(false);
  }

  // Page behind stays put, focus stays inside, Escape is a "no thanks".
  const onEscape = useRef(dismiss);
  useEffect(() => {
    onEscape.current = dismiss;
  });
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = 'hidden';
    panel.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return onEscape.current();
      if (e.key !== 'Tab') return;
      const all = panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled)');
      if (!all?.length) return;
      const [head, last] = [all[0], all[all.length - 1]];
      const at = document.activeElement;
      if (e.shiftKey ? at === head || at === panel.current : at === last) {
        e.preventDefault();
        (e.shiftKey ? last : head).focus();
      }
    };
    window.addEventListener('keydown', key);
    return () => {
      root.style.overflow = before;
      window.removeEventListener('keydown', key);
    };
  }, [open]);

  if (!open) return null;
  const offer =
    open === 'deep_read'
      ? {
          Icon: IconEye,
          title: 'You saw what was found. Want to know what it means?',
          body: 'An AI deep read of your results: how a recruiter, a date and a scammer would read them, with one concrete fix for each.',
          cta: `Add AI deep read · ${p.deepReadPrice}`,
          price: p.deepReadPrice,
        }
      : {
          Icon: IconTrash,
          title: 'We file the takedowns for you.',
          body: `We send the opt-out request for ${p.brokers === 1 ? 'the data-broker listing' : `each of the ${p.brokers} data-broker listings`} in this report, so you don’t have to. Sites usually act within days to a few weeks; we can’t promise that every one does.`,
          cta: `File my takedowns · ${p.removalPrice}`,
          price: p.removalPrice,
        };
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 sm:items-center print:hidden" onClick={(e) => e.target === e.currentTarget && dismiss()}>
      <div
        key={open}
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal
        aria-labelledby="offer-title"
        className="animate-sheet safe-bottom max-h-dvh w-full max-w-md overflow-y-auto rounded-t-3xl border border-b-0 border-line-strong bg-surface-2 px-5 pt-6 shadow-[0_-30px_90px_rgba(0,0,0,.8)] outline-none! sm:rounded-b-3xl sm:border-b"
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-line-strong bg-surface-3 text-silver"><offer.Icon size={22} /></span>
        <h2 id="offer-title" className="mt-4 text-[24px] font-medium leading-tight tracking-tight text-balance">{offer.title}</h2>
        <p className="mt-2 text-mute">{offer.body}</p>
        <button type="button" onClick={accept} disabled={busy} className="btn-primary mt-5">
          {busy ? <Spinner /> : offer.cta}
        </button>
        <p className="mt-2.5 text-center text-[13px] leading-snug text-silver">Optional. One-time {offer.price}, charged to the card you just used. Nothing renews.</p>
        {error && <p className="mt-2 text-center text-sm text-danger-ink" role="alert">{error}</p>}
        <button type="button" onClick={dismiss} disabled={busy} className="mb-1 mt-1 min-h-11 w-full py-3 text-sm text-mute underline underline-offset-2 disabled:opacity-50">
          No thanks
        </button>
      </div>
    </div>
  );
}

/** Deep read bought from inside the report (one tap, saved card). */
export function BuyDeepRead({ scanId, price }: { scanId: string; price: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          track('cta_tap', { cta: 'deep_read_inline' }, scanId);
          try {
            await buyAddOn(scanId, 'deep_read');
            router.refresh();
          } catch (e: any) {
            setError(e?.message ?? 'Payment failed');
            setBusy(false);
          }
        }}
        className="btn-primary mt-4"
      >
        {busy ? <Spinner /> : `Unlock deep read · ${price}`}
      </button>
      <p className="mt-2.5 text-center text-[13px] leading-snug text-silver">One-time, charged to your saved card. Nothing renews.</p>
      {error && <p className="mt-1 text-center text-sm text-danger-ink" role="alert">{error}</p>}
    </>
  );
}
