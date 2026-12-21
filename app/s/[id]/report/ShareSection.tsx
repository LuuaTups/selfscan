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
  const [fill, text, glow] =
    { high: ['bg-danger', 'text-danger-ink', 'rgba(239,35,60,.34)'], medium: ['bg-warn-ink', 'text-warn-ink', 'rgba(251,191,36,.22)'], low: ['bg-positive', 'text-positive-ink', 'rgba(45,212,160,.24)'] }[severity(score)];
  return (
    <div
      ref={ref}
      role="img"
      aria-label={`Your share card: ${score} out of 100, ${label}`}
      className="mx-auto flex aspect-[9/14] w-[236px] rotate-[-2deg] flex-col rounded-[20px] border border-silver/40 bg-[#191c24] p-5 shadow-[0_30px_70px_-20px_rgba(0,0,0,1),inset_0_1px_0_rgba(255,255,255,.16)] sm:w-[264px] sm:p-6"
      style={{ backgroundImage: `radial-gradient(95% 60% at 50% 36%, ${glow}, transparent), linear-gradient(160deg, #262a35, #12141a 75%)` }}
    >
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.18em] text-ink">
          <svg width="19" height="19" viewBox="0 0 64 64" fill="none" aria-hidden>
            <path d="M14 50V14l18 20 18-20v36" stroke="#DFE5EB" strokeWidth="6" />
            <path d="M6 43 58 29" stroke="#EF233C" strokeWidth="4" />
          </svg>
          {BRAND}
        </span>
        <span className="num text-[11px] text-silver">Tier {tier + 1}/5</span>
      </div>
      <div className="my-auto">
        <p className="num whitespace-nowrap leading-none">
          <span className="text-[68px] font-medium tracking-tighter text-ink sm:text-[76px]">{score}</span>
          <span className="text-[18px] text-silver"> / 100</span>
        </p>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/15">
          <div className={`h-full rounded-full ${fill}`} style={{ width: `${score}%` }} />
        </div>
        <p className={`mt-5 text-[23px] font-semibold uppercase leading-none tracking-tight sm:text-[26px] ${text}`}>{label}</p>
        <p className="mt-2 text-[13px] leading-snug text-silver">{line}</p>
      </div>
      <p className="num flex justify-between whitespace-nowrap border-t border-silver/25 pt-3 text-[11px] text-silver">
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
      <h2 className="text-[24px] font-medium leading-tight tracking-tight sm:text-[30px]">{title}</h2>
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
