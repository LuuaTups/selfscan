'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { track } from '@/components/track';
import { Spinner } from '@/components/ui';

const TONE = { high: 'text-danger-ink', medium: 'text-warn-ink', low: 'text-ink' } as const; // unpaid: a low score is not an all-clear
const FILL = { high: 'bg-danger', medium: 'bg-warn-ink', low: 'bg-silver' } as const;

/**
 * "Share your privacy score": a quiet, secondary block under the paywall and the leak alerts, never above the unlock. The link
 * (POST /api/scans/[id]/score-share) opens a public page with the score and counts only. Made on the first tap, reused after.
 */
export function ScoreShare({
  scanId,
  score,
  severity,
  rows,
  className = '',
}: {
  scanId: string;
  score: number;
  severity: keyof typeof TONE;
  rows: { n: number; label: string }[];
  className?: string;
}) {
  const uid = useId();
  const ref = useRef<HTMLElement>(null);
  const url = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [manual, setManual] = useState<string | null>(null);

  // Once per page view, when the block scrolls into view.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        track('share_card_view', { where: 'results' }, scanId);
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [scanId]);

  async function link(): Promise<string> {
    if (url.current) return url.current;
    const r = await fetch(`/api/scans/${scanId}/score-share`, { method: 'POST' });
    const data = await r.json().catch(() => null);
    if (!r.ok || typeof data?.url !== 'string') throw new Error(data?.error ?? 'Could not make your link. Please try again.');
    url.current = data.url as string;
    return data.url as string;
  }

  /** Copies the link; when the browser refuses (no permission after the wait), shows it to copy by hand. */
  async function copy(u: string) {
    try {
      await navigator.clipboard.writeText(u);
      setMsg('Link copied');
    } catch {
      setManual(u);
      setMsg('Copy your link below.');
    }
  }

  async function run(via: 'native' | 'copy') {
    setMsg(null);
    setBusy(true);
    let u: string;
    try {
      u = await link();
    } catch (e) {
      setBusy(false);
      return setMsg(e instanceof Error ? e.message : 'Could not make your link. Please try again.');
    }
    const native = via === 'native' && typeof navigator.share === 'function';
    track('share_click', { via: native ? 'native' : 'copy' }, scanId);
    try {
      if (native) await navigator.share({ title: 'My internet exposure score', text: `My internet exposure score is ${score}/100. How exposed are you?`, url: u });
      else await copy(u);
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') return; // closed the share sheet: nothing to say
      // Some browsers refuse the share sheet after the wait for the link: copying still works, and the next tap shares at once.
      await copy(u);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section ref={ref} aria-labelledby={`${uid}-title`} className={`hairline-t pt-9 md:pt-12 ${className}`}>
      <div className="grid gap-x-16 gap-y-5 lg:grid-cols-[1fr_2fr]">
        <h2 id={`${uid}-title`} className="font-display text-[29px] leading-tight text-ink sm:text-[34px]">
          Share your privacy score
        </h2>
        <div className="max-w-[560px]">
          <div className="border-y border-line py-5" aria-label={`Internet exposure score ${score} out of 100`}>
            <p className="text-[13px] text-mute">Internet exposure score</p>
            <p className="mt-1 whitespace-nowrap leading-none">
              <span className={`numeral text-[56px] ${TONE[severity]}`}>{score}</span>
              <span className="font-display text-[20px] text-mute"> /100</span>
            </p>
            <div className="mt-3 h-[2px] overflow-hidden bg-white/15">
              <div className={`h-full ${FILL[severity]}`} style={{ width: `${score}%` }} />
            </div>
            <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1.5 text-[14px] sm:grid-cols-3">
              {rows.map((r) => (
                <li key={r.label} className="flex items-baseline gap-2 text-silver">
                  <span className="num text-ink">{r.n}</span>
                  <span>{r.label}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="mt-4 text-[15px] leading-relaxed text-mute">Only your score and counts. Never your email, name or what we found.</p>
          <button type="button" onClick={() => run('native')} disabled={busy} className="btn-ghost mt-4 min-h-[48px] text-ink">
            {busy ? <Spinner /> : 'Share my score'}
          </button>
          <button type="button" onClick={() => run('copy')} disabled={busy} className="link mt-1 w-full py-2.5 text-sm">
            Copy link
          </button>
          <div aria-live="polite">
            {msg && <p className="mt-1 text-center text-sm text-mute">{msg}</p>}
            {manual && (
              <input
                readOnly
                value={manual}
                aria-label="Your share link"
                onFocus={(e) => e.currentTarget.select()}
                className="field mt-2 h-11 min-w-0 text-[14px]"
              />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
