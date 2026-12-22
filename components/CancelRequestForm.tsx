'use client';

import { useId, useState } from 'react';

export const CANCEL_REQUEST_RECEIVED =
  "Request received. Your subscription will be cancelled within 2 business days and you won't be charged again. We've sent you a confirmation email.";

/**
 * Cancellation by request, on /account and /cancel. It only sends a request (POST /api/cancel-request): the subscription is
 * cancelled by hand. The answer is the same whether or not the email has a subscription.
 */
export function CancelRequestForm({ defaultEmail, source, autoFocus = false, className = '' }: { defaultEmail?: string | null; source: '/account' | '/cancel'; autoFocus?: boolean; className?: string }) {
  const uid = useId();
  const [email, setEmail] = useState(defaultEmail ?? '');
  const [reason, setReason] = useState('');
  const [website, setWebsite] = useState(''); // honeypot
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);

  if (state === 'done')
    return (
      <p className={`border-y border-line py-5 text-[16px] leading-relaxed text-ink ${className}`} role="status">
        {CANCEL_REQUEST_RECEIVED}
      </p>
    );

  return (
    <form
      className={`border-y border-line py-5 ${className}`}
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        const typed = email.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(typed)) {
          setError('Enter the email address you subscribed with.');
          return;
        }
        setState('busy');
        const r = await fetch('/api/cancel-request', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: typed, reason, website, source }),
        }).catch(() => null);
        if (r?.ok) return setState('done');
        const data = await r?.json().catch(() => null);
        setError(data?.error ?? 'Something went wrong and nothing was sent. Please try again.');
        setState('idle');
      }}
    >
      <label htmlFor={`${uid}-email`} className="block text-[15px] font-medium text-ink">
        Email you subscribed with
      </label>
      <input
        id={`${uid}-email`}
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        required
        autoFocus={autoFocus}
        placeholder="you@email.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        aria-invalid={!!error || undefined}
        aria-describedby={error ? `${uid}-error` : undefined}
        className="field mt-2 h-12 text-[16px]"
      />

      <label htmlFor={`${uid}-reason`} className="mt-5 block text-[15px] font-medium text-ink">
        Reason <span className="font-normal text-mute">(optional)</span>
      </label>
      <textarea
        id={`${uid}-reason`}
        rows={3}
        maxLength={1000}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        className="field mt-2 resize-y py-3 text-[16px] leading-relaxed"
      />

      {/* Honeypot: hidden from people and screen readers, filled by bots. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor={`${uid}-website`}>Website</label>
        <input id={`${uid}-website`} type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>

      {error && (
        <p id={`${uid}-error`} className="mt-4 text-sm text-danger-ink" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={state === 'busy'} className="btn-primary mt-5">
        {state === 'busy' ? 'Sending…' : 'Send cancellation request'}
      </button>
      <p className="mt-3 text-[13px] leading-relaxed text-mute">We cancel it by hand within 2 business days. No further charges after that.</p>
    </form>
  );
}
