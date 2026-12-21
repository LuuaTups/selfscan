'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { track } from '@/components/track';
import { isBasic, isPlus } from '@/lib/config';

type Reason = 'too_expensive' | 'done' | 'didnt_work' | 'other';
const REASONS: [Reason, string][] = [
  ['too_expensive', 'Too expensive'],
  ['done', 'Already cleaned up / done'],
  ['didnt_work', "Didn't work for me"],
  ['other', 'Other'],
];

type Save = { title: string; body: string; cta?: string; href?: string; run?: { url: string; body: object; done: string } };

type CancelProps = {
  subscriptionId: string;
  sku: string;
  canPause: boolean;
  /** The purchase behind this subscription while it can still be refunded here, otherwise null. */
  refundPurchaseId: string | null;
  refundDays: number;
  supportEmail: string;
};

/** One optional question that picks the one save offer shown. "Confirm cancel" works from the start, answered or not. */
export function CancelButton(p: CancelProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<Reason | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function post(url: string, body: object, ok: string) {
    setBusy(true);
    setError(null);
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    if (r?.ok) {
      setDone(ok);
      router.refresh();
      return;
    }
    const data = await r?.json().catch(() => null);
    setError(data?.error ?? 'Something went wrong. Nothing was changed, please try again.');
  }

  if (done) return <p className="mt-3 text-sm text-silver" role="status">{done}</p>;
  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="btn-ghost mt-4">
        Cancel subscription
      </button>
    );

  const save = reason ? saveOffer(reason, p) : null;
  const cta = 'btn-primary min-h-12!';
  return (
    <div className="animate-tab mt-4 border-t border-vault-border pt-4">
      <p className="text-[16px] font-medium" id={`why-${p.subscriptionId}`}>Why are you leaving?</p>
      <p className="mt-0.5 text-[13px] text-mute">Optional. You can cancel without answering.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-labelledby={`why-${p.subscriptionId}`}>
        {REASONS.map(([key, text]) => (
          <button
            key={key}
            role="radio"
            aria-checked={reason === key}
            disabled={busy}
            onClick={() => {
              if (reason === key) return;
              setReason(key);
              track('cancel_reason', { reason: key, sku: p.sku });
            }}
            className={`flex min-h-12 items-center gap-2.5 rounded-xl border px-3.5 py-2 text-left text-[15px] leading-tight transition-colors ${reason === key ? 'border-silver/70 bg-vault-2 text-ink' : 'border-vault-border text-silver hover:border-silver/40 hover:bg-vault-2'}`}
          >
            <span className={`h-4 w-4 shrink-0 rounded-full border-2 transition-colors ${reason === key ? 'border-silver bg-silver shadow-[inset_0_0_0_2px_var(--color-vault-2)]' : 'border-mute'}`} aria-hidden />
            {text}
          </button>
        ))}
      </div>

      {save && (
        <div className="mt-3 rounded-xl border border-vault-border bg-vault-2 p-4" aria-live="polite">
          <p className="font-medium">{save.title}</p>
          <p className="mt-1 text-sm leading-relaxed text-mute">{save.body}</p>
          {save.run && (
            <button disabled={busy} onClick={() => post(save.run!.url, save.run!.body, save.run!.done)} className={`mt-3 ${cta}`}>
              {save.cta}
            </button>
          )}
          {save.href && (
            <a href={save.href} className={`mt-3 ${cta}`}>
              {save.cta}
            </a>
          )}
        </div>
      )}

      {error && <p className="mt-3 text-sm text-danger-ink" role="alert">{error}</p>}
      <button
        disabled={busy}
        onClick={() => post('/api/account/cancel', { subscriptionId: p.subscriptionId }, 'Cancelled. No further charges.')}
        className="btn-ghost mt-3 border-silver/50! text-ink!"
      >
        Confirm cancel
      </button>
      <p className="mt-1.5 text-center text-[13px] text-mute">You keep access until the end of the period you paid for.</p>
      <button disabled={busy} onClick={() => setOpen(false)} className="mt-1 h-11 w-full text-sm text-mute underline underline-offset-4 transition-colors hover:text-ink">
        Keep my subscription
      </button>
    </div>
  );
}

/** Only offers the server can carry out: the monthly Basic plan sold before can pause once. Nothing here changes a plan or its price. */
function saveOffer(reason: Reason, p: CancelProps): Save | null {
  const pause = { url: '/api/account/save', body: { subscriptionId: p.subscriptionId, action: 'pause' }, done: 'Paused. No charge for the next 30 days.' };
  if (reason === 'too_expensive') {
    if (p.canPause) return { title: 'Pause for a month?', body: 'No charge for the next 30 days. After that it restarts by itself.', cta: 'Pause 1 month', run: pause };
    return null;
  }
  if (reason === 'didnt_work') {
    if (p.refundPurchaseId)
      return {
        title: 'Get all your money back',
        body: `You're within the ${p.refundDays}-day guarantee. This refunds everything you paid for this report and ends the subscription now.`,
        cta: 'Refund me and cancel',
        run: { url: '/api/account/refund', body: { purchaseId: p.refundPurchaseId }, done: 'Refunded and cancelled. It shows on your card in 5–10 days.' },
      };
    return { title: 'Tell us what went wrong', body: `Refunds from this page cover the first ${p.refundDays} days of a report. Outside that, write to us and we'll look at it.`, cta: 'Email support', href: `mailto:${p.supportEmail}?subject=${encodeURIComponent("The report didn't work for me")}` };
  }
  if (reason === 'done' && (isBasic(p.sku) || isPlus(p.sku))) {
    const body = isBasic(p.sku) ? 'Data brokers often list people again. Your plan re-runs your scan every month and emails you if something shows up.' : 'Data brokers often list people again. Your alerts re-check every day and email you if removed info returns.';
    return p.canPause ? { title: 'Removed info can come back', body: `${body} You can also pause for 30 days at no charge.`, cta: 'Pause 1 month', run: pause } : { title: 'Removed info can come back', body };
  }
  return null;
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
  const [done, setDone] = useState(false);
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
        <p className="text-sm text-silver" role="status">Everything has been deleted.</p>
      ) : (
        <button
          onClick={async () => {
            if (!confirm('Delete all your searches, results and your account? Active subscriptions are cancelled immediately. This cannot be undone.')) return;
            await fetch('/api/account/delete', { method: 'POST' });
            setDone(true);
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
  if (state === 'sent') return <p className="card mt-4 p-4 text-sm leading-relaxed">If that email has a report, a sign-in link is on its way. Check your inbox (and spam).</p>;
  return (
    <form
      className="card mt-4 p-4 sm:p-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setState('busy');
        await fetch('/api/auth/email-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) }).catch(() => {});
        setState('sent');
      }}
    >
      <p className="text-[16px] font-medium">Already paid? Email me a sign-in link</p>
      <div className="mt-2 flex gap-2">
        <input type="email" inputMode="email" autoComplete="email" aria-label="Your email" placeholder="you@email.com" value={email} onChange={(e) => setEmail(e.target.value)} className="field h-11 min-w-0 flex-1 px-3!" />
        <button disabled={state === 'busy'} className="btn-ghost min-h-11! w-auto! shrink-0">Send</button>
      </div>
    </form>
  );
}
