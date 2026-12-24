import type { Metadata } from 'next';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { Footer } from '@/components/Footer';
import { SEVERITY_LABEL, getScoreShare, isShareToken, shareRows } from '@/lib/score-shares';
import { archetype, severity } from '@/lib/scoring';
import { BRAND } from '@/lib/config';
import { ShareCta, TrackLanding } from './Tracking';

// Public page behind a shared "privacy score" link. Reads the numbers-only snapshot in score_shares and nothing else: no
// name, email, username, source, image, scan id or date can end up here. Not indexed (robots below and app/robots.ts).

const load = cache(async (token: string) => (isShareToken(token) ? getScoreShare(token) : null));

const TONE = { high: 'text-danger-ink', medium: 'text-warn-ink', low: 'text-positive-ink' } as const;
const FILL = { high: 'bg-danger', medium: 'bg-warn-ink', low: 'bg-positive' } as const;

const DESCRIPTION = `Someone shared their internet exposure score from ${BRAND}. Only the score and counts, nothing about who they are. Check your own footprint for free.`;

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const share = await load(token);
  if (!share) return { title: 'Not found', robots: { index: false, follow: true } };
  const title = `Internet exposure score: ${share.score}/100`;
  return {
    title,
    description: DESCRIPTION,
    robots: { index: false, follow: true },
    // The page's openGraph replaces the layout's; the image comes from ./opengraph-image.tsx (file metadata wins over config).
    openGraph: { type: 'website', url: `/score/${token}`, title, description: DESCRIPTION },
    twitter: { card: 'summary_large_image', title, description: DESCRIPTION, images: [{ url: `/score/${token}/opengraph-image`, width: 1200, height: 630, alt: title }] },
  };
}

export default async function ScorePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const share = await load(token);
  if (!share) notFound();
  const { score } = share;
  const sev = severity(score);
  const { label, line } = archetype(score);
  const rows = shareRows(share);

  return (
    <>
      <TrackLanding />
      <div className="mx-auto max-w-[620px] pb-16 pt-10 md:pt-16">
        <p className="text-[13px] uppercase tracking-[0.12em] text-mute">Shared from {BRAND}</p>
        <h1 className="display mt-3 text-[34px] sm:text-[44px]">Internet exposure score</h1>

        <div className="mt-8 border-y border-line py-7" role="img" aria-label={`${score} out of 100, ${SEVERITY_LABEL[sev].toLowerCase()}`}>
          <p className="whitespace-nowrap leading-none">
            <span className={`numeral text-[104px] sm:text-[132px] ${TONE[sev]}`}>{score}</span>
            <span className="font-display text-[26px] text-mute"> /100</span>
          </p>
          <div className="mt-5 h-[2px] overflow-hidden bg-white/15">
            <div className={`h-full ${FILL[sev]}`} style={{ width: `${score}%` }} />
          </div>
          <p className={`mt-5 text-[14px] font-medium ${TONE[sev]}`}>{SEVERITY_LABEL[sev]}</p>
          <p className="mt-1 font-display text-[30px] leading-tight text-ink sm:text-[36px]">{label}</p>
          <p className="mt-1.5 text-[15px] leading-snug text-silver">{line}</p>
        </div>

        <ul className="border-b border-line">
          {rows.map((r) => (
            <li key={r.label} className="ledger-row">
              <span className="text-[16px] leading-snug text-silver first-letter:uppercase sm:text-[17px]">{r.label}</span>
              <span className="numeral text-[30px] sm:text-[36px]">{r.n}</span>
            </li>
          ))}
        </ul>

        <p className="mt-6 text-[15px] leading-relaxed text-mute">
          The score goes up with every public trace a scan finds: most for a breach with passwords, then people-search listings, old accounts, pages and profiles. Each people-search site that could still list someone adds a little too, even before anything is matched on it. This page shows only the score and counts, never who it belongs to or what was found.
        </p>

        <ShareCta className="btn-primary mt-8 sm:max-w-[320px]" />
      </div>
      <Footer />
    </>
  );
}
