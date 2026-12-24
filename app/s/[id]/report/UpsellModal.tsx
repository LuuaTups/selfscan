'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { track } from '@/components/track';
import { Spinner } from '@/components/ui';

// The old post-unlock modal (deep read, then the $19.99 "we file it for you" removal) is gone: the post-unlock offer is now the
// DIY Removal Pack card (RemovalPackOffer.tsx). The deep read is still sold inside the report.
type Kind = 'deep_read';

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
      <p className="mt-2.5 text-[13px] leading-snug text-silver">One-time, charged to your saved card. Nothing renews.</p>
      {error && <p className="mt-1 text-center text-sm text-danger-ink" role="alert">{error}</p>}
    </>
  );
}
