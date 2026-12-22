'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { track } from '@/components/track';
import { IconChevron } from '@/components/icons';
import { isEmail } from '@/lib/target';

type Reason = 'too_expensive' | 'found_nothing' | 'temporary' | 'other';
const REASONS: [Reason, string][] = [
  ['too_expensive', 'Too expensive'],
  ['found_nothing', 'Found nothing'],
  ['temporary', 'Temporary'],
  ['other', 'Other'],
];

type CancelProps = {
  subscriptionId: string;
  sku: string;
  /** What the server can carry out for this subscription right now (lib/retention.ts). */
  canPause: boolean;
  canDiscount: boolean;
  pauseMonths: number;
  /** The next charge now, and after a pause. */
  renewsOn: string;
  renewsAfterPause: string | null;
  /** What the plan's report was about, to scan it again. */
  rescan: { name: string; city: string | null } | null;
  /** Set while this plan can still be refunded on this page. */
  refundDays: number | null;
};

type Offer = { title: string; body: string; cta: string; run: () => void };

/**
 * Three steps: why, one offer that fits the answer, confirm. Cancelling is one tap from every step ("Cancel now"), so it never
 * takes more than the 2 clicks promised at the checkout (lib/consent.ts), whatever is answered or skipped.
 */
export function CancelButton(p: CancelProps) {
  const router = useRouter();
  const [step, setStep] = useState<0 | 1 | 2 | 3>(0);
  const [reason, setReason] = useState<Reason | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const heading = useRef<HTMLParagraphElement>(null);

  // Each step replaces the last one: tell screen readers and keyboards where they are now.
  useEffect(() => {
    if (step) heading.current?.focus({ preventScroll: true });
  }, [step]);

  async function post(url: string, body: object): Promise<any | null> {
    setBusy(true);
    setError(null);
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const data = await r?.json().catch(() => null);
    if (r?.ok) return data ?? {};
    setBusy(false);
    setError(data?.error ?? 'Something went wrong. Nothing was changed, please try again.');
    return null;
  }

  async function change(url: string, body: object, ok: string) {
    if (!(await post(url, body))) return;
    setBusy(false);
    setDone(ok);
    router.refresh();
  }

  const go = (to: 0 | 1 | 2 | 3) => {
    setError(null);
    setStep(to);
  };
  const cancel = () => change('/api/account/cancel', { subscriptionId: p.subscriptionId }, 'Cancelled. No further charges.');
  const pause = () => change('/api/account/save', { subscriptionId: p.subscriptionId, action: 'pause' }, `Paused for ${p.pauseMonths} months. Your report stays open.`);
  const discount = () => change('/api/account/save', { subscriptionId: p.subscriptionId, action: 'discount' }, '50% off is on for the next 3 months.');
  async function rescan() {
    if (!p.rescan) return router.push('/');
    track('cta_tap', { cta: 'cancel_rescan' });
    const { name, city } = p.rescan;
    const r = await post('/api/scans', isEmail(name) ? { email: name } : { name, city });
    if (r?.id) router.push(`/s/${r.id}/scan`); // stays busy until the scan page is there
  }

  const pauseBody = `No charges and no re-scans for ${p.pauseMonths} months. Your report stays open${p.renewsAfterPause ? `, and your next charge moves from ${p.renewsOn} to ${p.renewsAfterPause}` : ''}. It starts again by itself.`;
  const pauseOffer: Offer | null = p.canPause ? { title: `Pause for ${p.pauseMonths} months instead?`, body: pauseBody, cta: `Pause for ${p.pauseMonths} months`, run: pause } : null;

  /** One offer per answer, and only what the server can do. Null goes straight to the confirmation. */
  function offerFor(r: Reason): Offer | null {
    if (r === 'found_nothing')
      return {
        title: 'Run a free re-scan?',
        body: `New pages turn up all the time. We’ll scan the public sources again now, at no charge.${p.refundDays ? ` You’re also still within the ${p.refundDays}-day guarantee: you can refund yourself in full under Purchases below.` : ''}`,
        cta: 'Run my free re-scan',
        run: rescan,
      };
    if (r === 'other' && p.canDiscount) return { title: '50% off for 3 months?', body: 'Keep your plan at half price for the next 3 months. After that it goes back to your regular price, until you cancel.', cta: 'Take 50% off', run: discount };
    return pauseOffer;
  }

  if (done) return <p className="mt-3 text-sm text-silver" role="status">{done}</p>;
  if (!step)
    return (
      <button onClick={() => go(1)} className="btn-ghost mt-4">
        Cancel subscription
      </button>
    );

  const offer = reason ? offerFor(reason) : null;
  const small = 'min-h-11 w-full py-2 text-sm text-mute underline underline-offset-4 transition-colors hover:text-ink disabled:opacity-50';
  const title = 'mt-1 font-display text-[27px] leading-tight outline-none! text-balance';
  return (
    <div key={step} className="animate-tab mt-4 border-t border-line pt-4">
      <p className="text-[13px] text-mute">Step {step} of 3</p>

      {step === 1 && (
        <>
          <p ref={heading} tabIndex={-1} id={`why-${p.subscriptionId}`} className={title}>Why are you leaving?</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2" role="group" aria-labelledby={`why-${p.subscriptionId}`}>
            {REASONS.map(([key, text]) => (
              <button
                key={key}
                disabled={busy}
                onClick={() => {
                  setReason(key);
                  track('cancel_reason', { reason: key, sku: p.sku });
                  go(offerFor(key) ? 2 : 3);
                }}
                className="flex min-h-12 items-center justify-between gap-2.5 rounded-xl border border-line-strong px-3.5 py-2 text-left text-[15px] leading-tight text-silver transition-colors hover:border-silver/40 hover:bg-surface-2"
              >
                {text}
                <IconChevron size={16} className="shrink-0 text-mute" />
              </button>
            ))}
          </div>
        </>
      )}

      {step === 2 && offer && (
        <>
          <p ref={heading} tabIndex={-1} className={title}>{offer.title}</p>
          <p className="mt-1.5 text-sm leading-relaxed text-mute">{offer.body}</p>
          <button disabled={busy} onClick={offer.run} className="btn-primary mt-4">
            {offer.cta}
          </button>
          <button disabled={busy} onClick={() => go(3)} className="btn-ghost mt-2">
            No thanks, continue
          </button>
        </>
      )}

      {step === 3 && (
        <>
          <p ref={heading} tabIndex={-1} className={title}>Cancel your subscription?</p>
          <p className="mt-1.5 text-sm leading-relaxed text-mute">You keep access until the end of the period you paid for, and there are no further charges.</p>
          {p.canPause && <p className="mt-2 text-sm leading-relaxed text-mute">Or pause: {pauseBody.charAt(0).toLowerCase() + pauseBody.slice(1)}</p>}
          <button disabled={busy} onClick={p.canPause ? pause : () => go(0)} className="btn-primary mt-4 min-h-[60px]! text-[17px]!">
            {p.canPause ? 'Pause instead' : 'Keep my plan'}
          </button>
        </>
      )}

      {error && <p className="mt-3 text-sm text-danger-ink" role="alert">{error}</p>}
      <button disabled={busy} onClick={cancel} className={`mt-2 ${small}`}>
        {step === 3 ? 'Cancel anyway' : 'Cancel now'}
      </button>
      {(step !== 3 || p.canPause) && (
        <button disabled={busy} onClick={() => go(0)} className={small}>
          Keep my subscription
        </button>
      )}
    </div>
  );
}

export function RefundButton({ purchaseId, days }: { purchaseId: string; days: number }) {
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'confirm' | 'busy' | 'done' | 'error'>('idle');
  if (state === 'done') return <p className="mt-2 text-silver" role="status">Refunded. It shows on your card in 5–10 days.</p>;
  if (state === 'confirm' || state === 'busy')
    return (
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button
          disabled={state === 'busy'}
          onClick={async () => {
            setState('busy');
            const r = await fetch('/api/account/refund', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ purchaseId }) });
            setState(r.ok ? 'done' : 'error');
            router.refresh();
          }}
          className="h-11 rounded-xl border border-silver/50 bg-surface-3 font-medium text-ink transition-colors hover:border-silver disabled:opacity-50"
        >
          Yes, refund &amp; cancel
        </button>
        <button onClick={() => setState('idle')} className="h-11 rounded-xl border border-line-strong font-medium text-mute transition-colors hover:bg-surface-2 hover:text-ink">Keep it</button>
      </div>
    );
  return (
    <button onClick={() => setState('confirm')} className="mt-2 py-1 text-[13px] text-mute underline underline-offset-4 transition-colors hover:text-ink">
      {state === 'error' ? 'Refund failed. Try again' : `Get a full refund (${days}-day guarantee)`}
    </button>
  );
}

export function BillingButton() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const r = await fetch('/api/account/portal', { method: 'POST' }).then((x) => x.json()).catch(() => null);
        if (r?.url) location.href = r.url;
        else setBusy(false);
      }}
      className="btn-ghost"
    >
      {busy ? 'Opening…' : 'Update card · invoices'}
    </button>
  );
}

export function AccountActions({ signedIn }: { signedIn: boolean }) {
  const router = useRouter();
  const [done, setDone] = useState<null | { cancelRequested: boolean }>(null);
  return (
    <section className="mt-10 space-y-3 border-t border-line pt-6">
      {signedIn && (
        <button
          onClick={async () => {
            await fetch('/api/auth/logout', { method: 'POST' });
            router.push('/');
          }}
          className="btn-ghost"
        >
          Sign out
        </button>
      )}
      {done ? (
        <p className="text-sm text-silver" role="status">
          Everything has been deleted.
          {done.cancelRequested && ' We have also received a cancellation request for your paid subscription: it will be cancelled within 2 business days and you won’t be charged again.'}
        </p>
      ) : (
        <button
          onClick={async () => {
            if (!confirm('Delete all your searches, results and personal details? This cannot be undone. A paid subscription is not cancelled instantly: deleting your data sends us a cancellation request, and we cancel it within 2 business days. Your billing records are kept as required for accounting.')) return;
            const r = await fetch('/api/account/delete', { method: 'POST' }).then((x) => x.json()).catch(() => null);
            setDone({ cancelRequested: !!r?.cancelRequested });
            router.refresh();
          }}
          className="h-12 w-full rounded-xl border border-danger/50 text-[15px] font-medium text-danger-ink transition-colors hover:bg-danger/10"
        >
          Delete my data
        </button>
      )}
    </section>
  );
}

/** For someone who paid on another device / browser: a sign-in link by email. */
export function EmailSignIn() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  if (state === 'sent') return <p className="mt-6 border-y border-line py-5 text-[15px] leading-relaxed">If that email has a report, a sign-in link is on its way. Check your inbox (and spam).</p>;
  return (
    <form
      className="mt-6 border-y border-line py-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setState('busy');
        await fetch('/api/auth/email-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) }).catch(() => {});
        setState('sent');
      }}
    >
      <p className="text-[16px] font-medium">Already paid? Email me a sign-in link</p>
      <div className="mt-3 flex gap-2">
        <input type="email" inputMode="email" autoComplete="email" aria-label="Your email" placeholder="you@email.com" value={email} onChange={(e) => setEmail(e.target.value)} className="field h-11 min-w-0 flex-1 px-3!" />
        <button disabled={state === 'busy'} className="btn-ghost min-h-11! w-auto! shrink-0">Send</button>
      </div>
    </form>
  );
}
