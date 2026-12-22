'use client';

import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { CancelRequestForm } from '@/components/CancelRequestForm';

/**
 * Cancelling is by request: one tap opens the form inline (prefilled with the signed-in email), the second sends it.
 * Nothing here cancels in Stripe; the subscription is cancelled by hand within 2 business days.
 */
export function CancelSubscription({ email }: { email: string | null }) {
  const [open, setOpen] = useState(false);
  const formId = useId();
  return (
    <div className="mt-4">
      <button type="button" onClick={() => setOpen((x) => !x)} aria-expanded={open} aria-controls={open ? formId : undefined} className="btn-ghost">
        Cancel subscription
      </button>
      {open && (
        <div id={formId} className="animate-tab mt-3">
          <CancelRequestForm source="/account" defaultEmail={email} autoFocus={!email} />
        </div>
      )}
    </div>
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
