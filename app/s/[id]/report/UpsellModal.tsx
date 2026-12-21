'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { track } from '@/components/track';
import { Spinner } from '@/components/ui';
import { IconEye } from '@/components/icons';

async function buyDeepRead(scanId: string) {
  const res = await fetch('/api/upsell', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scanId, kind: 'deep_read' }) });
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

const TITLE = 'How a recruiter, a date and a scammer read you';

/** Post-purchase one-click offer on the saved card: the one-time deep read. Shown once. */
export function UpsellModal({ scanId, price }: { scanId: string; price: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setOpen(true);
      track('upsell_view', { kind: 'deep_read' }, scanId);
    }, 3600); // after the declassify animation
    return () => clearTimeout(t);
  }, [scanId]);

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      await buyDeepRead(scanId);
      setOpen(false);
      router.refresh();
    } catch (e: any) {
      setError(e?.message ?? 'Payment failed');
      setBusy(false);
    }
  }

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70" role="dialog" aria-modal aria-label={TITLE}>
      <div className="animate-sheet safe-bottom w-full max-w-md rounded-t-3xl border border-b-0 border-line-strong bg-surface-2 px-5 pt-6 shadow-[0_-30px_90px_rgba(0,0,0,.8)] sm:mb-6 sm:rounded-b-3xl sm:border-b">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-line-strong bg-surface-3 text-silver"><IconEye size={22} /></span>
        <h2 className="mt-4 text-[24px] font-medium leading-tight tracking-tight">{TITLE}</h2>
        <p className="mt-2 text-mute">An AI read of your results from three angles, with one concrete fix for each.</p>
        <button onClick={accept} disabled={busy} className="btn-primary mt-5">
          {busy ? <Spinner /> : `Add deep read · ${price}`}
        </button>
        <p className="mt-2.5 text-center text-[13px] leading-snug text-silver">One-time {price}, charged to the card you just used. Nothing renews.</p>
        {error && <p className="mt-2 text-center text-sm text-danger-ink" role="alert">{error}</p>}
        <button
          onClick={() => {
            track('upsell_decline', { kind: 'deep_read' }, scanId);
            setOpen(false);
          }}
          className="mb-2 mt-1 w-full py-3 text-sm text-mute underline underline-offset-2"
        >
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
            await buyDeepRead(scanId);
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
