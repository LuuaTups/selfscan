'use client';

import { useEffect, useRef, useState } from 'react';
import { track } from '@/components/track';
import { Spinner } from '@/components/ui';
import { BRAND, YEARLY_PRICE } from '@/lib/config';
import { archetype, severity } from '@/lib/scoring';

/** The shared card in small, drawn in HTML: there at once and sharp, with nothing to download. Same tiers and colours as the 9:16 image (api/share/[id]/card). */
function CardPreview({ score, total, ref }: { score: number; total?: number; ref: React.Ref<HTMLDivElement> }) {
  const { label, line } = archetype(score);
  const tier = Math.min(4, Math.floor(score / 20));
  const [fill, text] =
    { high: ['bg-danger', 'text-danger-ink'], medium: ['bg-warn-ink', 'text-warn-ink'], low: ['bg-positive', 'text-positive-ink'] }[severity(score)];
  return (
    <div
      ref={ref}
      role="img"
      aria-label={`Your share card: ${score} out of 100, ${label}`}
      className="mx-auto flex aspect-[9/14] w-[236px] flex-col border border-line-strong bg-bg p-5 sm:w-[264px] sm:p-6"
    >
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 font-display text-[22px] leading-none text-ink">
          <svg width="19" height="19" viewBox="0 0 64 64" fill="none" aria-hidden>
            <path d="M14 50V14l18 20 18-20v36" stroke="#ECEEF2" strokeWidth="6" />
            <path d="M6 43 58 29" stroke="#EF233C" strokeWidth="4" />
          </svg>
          {BRAND}
        </span>
        <span className="text-[12px] text-silver">Tier {tier + 1}/5</span>
      </div>
      <div className="my-auto">
        <p className="whitespace-nowrap leading-none">
          <span className="numeral text-[112px] sm:text-[126px]">{score}</span>
          <span className="font-display text-[24px] text-mute"> /100</span>
        </p>
        <div className="mt-5 h-[2px] overflow-hidden bg-white/15">
          <div className={`h-full ${fill}`} style={{ width: `${score}%` }} />
        </div>
        <p className={`mt-5 font-display text-[31px] leading-none sm:text-[35px] ${text}`}>{label}</p>
        <p className="mt-2 text-[13px] leading-snug text-silver">{line}</p>
      </div>
      <p className="flex justify-between whitespace-nowrap border-t border-line-strong pt-3 text-[12px] text-silver">
        <span>{total != null ? `${total} result${total === 1 ? '' : 's'}` : 'Exposure score'}</span>
        <span>Hide better?</span>
      </p>
    </div>
  );
}

/** Share loop: 9:16 card (label, counts and score, no private data) with a challenge / referral link. Sharing unlocks nothing. */
export function ShareSection({ scanId, shareUrl, score, total, title = 'Share your score' }: { scanId: string; shareUrl: string; score: number; total?: number; title?: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const cardUrl = `/api/share/${scanId}/card`;
  const card = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!card.current) return;
    const seen = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        seen.disconnect();
        track('share_card_view', {}, scanId);
      },
      { threshold: 0.5 },
    );
    seen.observe(card.current);
    return () => seen.disconnect();
  }, [scanId]);

  async function share() {
    setBusy(true);
    setMsg(null);
    try {
      const blob = await (await fetch(cardUrl)).blob();
      const file = new File([blob], 'my-exposure-score.png', { type: 'image/png' });
      const text = total
        ? `I just ran ${BRAND} on myself: ${total} thing${total === 1 ? ' is' : 's are'} still online about me. What’s still out there about you? ${shareUrl}`
        : `I got ${score}/100 on my internet exposure score. Can you hide better? ${shareUrl}`;
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text }); // link is in the text — add it as a link sticker on Stories
      } else if (navigator.share) {
        await navigator.share({ text, url: shareUrl });
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = file.name;
        a.click();
        setMsg('Card downloaded. Post it to your story.');
      }
      track('share', {}, scanId);
    } catch (e: any) {
      if (e?.name !== 'AbortError') {
        setMsg('Sharing failed. Try again.');
        track('share_fail', { error: String(e?.name) }, scanId);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card mt-14 grid items-center gap-x-12 gap-y-6 overflow-hidden p-5 sm:p-8 md:mt-20 md:grid-cols-[auto_1fr]">
      <CardPreview ref={card} score={score} total={total} />
      <div className="max-w-[460px]">
      <h2 className="section-title">{title}</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-mute">
        Only your label, score and counts. Never your name, your email or what we found.
        {' '}Friends who use your link scan for free, and the full report is {YEARLY_PRICE} (basically free).
      </p>
      <button onClick={share} disabled={busy} className="btn-ghost mt-5 min-h-[52px]!">
        {busy ? <Spinner /> : 'Share to story'}
      </button>
      <button
        onClick={async () => {
          await navigator.clipboard?.writeText(shareUrl).catch(() => {});
          setMsg('Link copied. Paste it as a link sticker on your Story.');
          track('share', { via: 'copy' }, scanId);
        }}
        className="link mt-1.5 w-full py-2.5 text-sm"
      >
        Copy my link
      </button>
      {msg && <p className="mt-2 text-center text-sm text-mute" role="status">{msg}</p>}
      </div>
    </section>
  );
}
