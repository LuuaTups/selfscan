'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { adEvent } from '@/components/Ads';
import { track } from '@/components/track';
import { Spinner } from '@/components/ui';
import { trackBehavior } from '@/lib/analytics-client';
import { DEFAULT_CTA, type Intent } from '@/lib/intents';
import { isEmail, normalizeEmail } from '@/lib/target';

/**
 * One field and one button. A single bar from sm up; on phones the button sits right under the field.
 * It is a real form: submitted before (or without) our JavaScript, it posts to /api/scans, which redirects to the scan.
 */
export function HeroForm({
  hook,
  refCode,
  intent = 'check_myself',
  intentParam = null,
  cta = DEFAULT_CTA,
  initialEmail = '',
  initialError = null,
  carry = {},
}: {
  hook: string | null;
  refCode: string | null;
  /** Why they came, from the ad's ?intent=. Never asked on the page: it only travels with the scan. */
  intent?: Intent;
  /** The ad's ?intent= value, when it is one we know. */
  intentParam?: string | null;
  /** The button, in the words of the ad. */
  cta?: string;
  /** What they typed, and what was wrong with it, after a submit without JavaScript. */
  initialEmail?: string;
  initialError?: string | null;
  /** Ad click ids and a friend's score from the address, for a submit without JavaScript. */
  carry?: Record<string, string | undefined>;
}) {
  const router = useRouter();
  const [email, setEmail] = useState(initialEmail);
  const [error, setError] = useState<string | null>(initialError);
  const [loading, setLoading] = useState(false);
  const reported = useRef(new Set<string>());
  const input = useRef<HTMLInputElement>(null);
  /** Set at once, unlike `loading`: two quick taps are still one scan. */
  const sending = useRef(false);
  const form = useRef<HTMLFormElement>(null);

  // On a slow phone they may have typed before React was listening: keep that.
  useEffect(() => {
    if (input.current?.value) setEmail(input.current.value);
  }, []);

  // Safari keeps the page as it was left: coming back with "Back" must not show a button that spins forever.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      sending.current = false;
      setLoading(false);
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  /** Once per visit to the page. Never what they typed. */
  function report(event: 'input_focus' | 'input_started') {
    if (reported.current.has(event)) return;
    reported.current.add(event);
    trackBehavior(event, { hook });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sending.current) return;
    const clean = normalizeEmail(input.current?.value ?? email);
    if (!isEmail(clean)) {
      setError(clean ? 'That email doesn’t look right. Check it and try again.' : 'Enter your email address.');
      document.getElementById('email')?.focus();
      return;
    }
    track('cta_tap', { cta: 'scan_me' });
    trackBehavior('scan_submitted', { hook, ref: refCode, intent, intent_param: intentParam });
    sending.current = true;
    setLoading(true);
    setError(null);
    const q = new URLSearchParams(location.search);
    // A request that hangs (old iOS, in-app browsers, a dropped connection) is handed to the browser as a plain form post.
    // The server recognises the same address from the last two minutes, so this never starts a second scan.
    const stop = typeof AbortController === 'undefined' ? null : new AbortController();
    let slow = false;
    const timer = setTimeout(() => {
      slow = true;
      stop?.abort();
      form.current?.submit();
    }, 10_000);
    const res = await fetch('/api/scans', {
      signal: stop?.signal,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: clean, hook, ref: refCode, intent, intentParam, ...Object.fromEntries(['fbclid', 'ttclid', 'vs'].map((k) => [k, q.get(k)])) }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    clearTimeout(timer);
    if (slow) return;
    if (!res?.ok || !data?.id) {
      setError(data?.error ?? 'Something went wrong. Try again.');
      sending.current = false;
      setLoading(false);
      return;
    }
    adEvent('Lead', { scanId: data.id });
    window.scrollTo(0, 0);
    const url = `/s/${data.id}/scan`;
    router.push(url);
    // If the client-side step gets stuck, load the page the ordinary way.
    setTimeout(() => location.pathname !== url && location.assign(url), 4000);
  }

  return (
    <form ref={form} onSubmit={submit} method="post" action="/api/scans" className="mx-auto mt-8 w-full max-w-xl md:mt-10" noValidate>
      {Object.entries({ ...carry, hook, ref: refCode, intent, intentParam }).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <div
        className={`email-bar grid gap-2.5 sm:flex sm:items-center sm:gap-1.5 sm:rounded-2xl sm:border sm:bg-surface sm:p-1.5 ${error ? 'sm:border-danger-ink/60' : 'sm:border-line-strong'}`}
      >
        <label htmlFor="email" className="sr-only">Your email address</label>
        <input
          ref={input}
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={200}
          placeholder="Enter your email address"
          value={email}
          onFocus={() => report('input_focus')}
          onChange={(e) => {
            if (e.target.value) report('input_started');
            setEmail(e.target.value);
            setError(null);
          }}
          aria-invalid={!!error}
          aria-describedby={error ? 'email-error' : undefined}
          className="field h-[58px] min-w-0 scroll-mt-[38vh] text-[17px] font-medium outline-none! sm:h-[54px] sm:flex-1 sm:border-0 sm:bg-transparent sm:shadow-none!"
        />
        <button type="submit" disabled={loading} className="btn-primary whitespace-nowrap sm:w-auto! sm:min-w-[206px] sm:shrink-0 sm:px-5!">
          {loading ? <Spinner /> : <>{cta} <span aria-hidden>→</span></>}
        </button>
      </div>
      {error && <p id="email-error" className="mt-2.5 text-sm text-danger-ink" role="alert">{error}</p>}
      <p className="mt-3.5 text-[12.5px] tracking-tight text-silver sm:text-[13.5px]">Free 30s scan · No card · No password</p>
      <p className="mt-1.5 whitespace-nowrap text-[clamp(10px,3vw,12px)] leading-snug tracking-tight text-mute sm:text-[13px]">Public sources only · We never access your accounts · Drealm OÜ</p>
    </form>
  );
}
