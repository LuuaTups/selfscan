'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { track } from '@/components/track';
import { trackBehavior } from '@/lib/analytics-client';

/**
 * Free leak alerts, for visitors who don't unlock: a secondary option under the paywall, never above it. Single opt-in
 * (POST /api/leak-alerts). Analytics carry the scan id and whether the address was prefilled, never the address.
 */
export function LeakAlertsOptIn({ scanId, defaultEmail, className = '' }: { scanId: string; defaultEmail: string | null; className?: string }) {
  const uid = useId();
  const ref = useRef<HTMLElement>(null);
  const [email, setEmail] = useState(defaultEmail ?? '');
  const [website, setWebsite] = useState(''); // honeypot
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);

  // Once per page view, when the form scrolls into view.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        track('alert_optin_view', { prefilled: !!defaultEmail }, scanId);
        trackBehavior('alert_optin_view', { scanId, prefilled: !!defaultEmail });
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [scanId, defaultEmail]);

  return (
    <section ref={ref} aria-labelledby={`${uid}-title`} className={`hairline-t pt-9 md:pt-12 ${className}`}>
      <div className="grid gap-x-16 gap-y-5 lg:grid-cols-[1fr_2fr]">
        <h2 id={`${uid}-title`} className="font-display text-[29px] leading-tight text-ink sm:text-[34px]">
          Not ready to unlock? Get free leak alerts
        </h2>
        <div className="max-w-[560px]">
          <p className="text-[16px] leading-relaxed text-mute">
            We check once a week whether your email address is newly listed in a public data breach, and email you only if it is. Free, no card.
          </p>

          <div aria-live="polite">
            {state === 'done' ? (
              <p className="mt-5 border-y border-line py-5 text-[16px] leading-relaxed text-ink">
                You&apos;re on the list. We&apos;ll email you only if a new breach includes this address. Unsubscribe any time from the link in every email.
              </p>
            ) : (
              <form
                className="mt-5"
                noValidate
                onSubmit={async (e) => {
                  e.preventDefault();
                  setError(null);
                  const typed = email.trim();
                  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(typed)) {
                    setError('Enter a valid email address.');
                    return;
                  }
                  setState('busy');
                  const r = await fetch('/api/leak-alerts', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email: typed, scanId, website }),
                  }).catch(() => null);
                  if (r?.ok) {
                    const prefilled = !!defaultEmail && typed.toLowerCase() === defaultEmail.toLowerCase();
                    track('alert_optin_submit', { prefilled }, scanId);
                    trackBehavior('alert_optin_submit', { scanId, prefilled });
                    return setState('done');
                  }
                  const data = await r?.json().catch(() => null);
                  setError(data?.error ?? (r ? 'Something went wrong and you were not signed up. Please try again.' : 'No connection. Please try again.'));
                  setState('idle');
                }}
              >
                <label htmlFor={`${uid}-email`} className="block text-[15px] font-medium text-ink">
                  Email for leak alerts
                </label>
                <input
                  id={`${uid}-email`}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  placeholder="you@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={!!error || undefined}
                  aria-describedby={`${error ? `${uid}-error ` : ''}${uid}-consent`}
                  className="field mt-2 h-12 min-w-0 text-[16px]"
                />

                {/* Honeypot: hidden from people and screen readers, filled by bots. */}
                <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
                  <label htmlFor={`${uid}-website`}>Website</label>
                  <input id={`${uid}-website`} type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
                </div>

                {error && (
                  <p id={`${uid}-error`} className="mt-3 text-sm text-danger-ink" role="alert">
                    {error}
                  </p>
                )}
                <button type="submit" disabled={state === 'busy'} className="btn-ghost mt-4 min-h-[48px] text-ink">
                  {state === 'busy' ? 'Signing you up…' : 'Email me leak alerts'}
                </button>
                <p id={`${uid}-consent`} className="mt-3 text-[13px] leading-relaxed text-mute">
                  By tapping the button you agree to get these alert emails at this address. Every email has an unsubscribe link. See our{' '}
                  <a href="/privacy" className="link">
                    privacy policy
                  </a>
                  .
                </p>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
