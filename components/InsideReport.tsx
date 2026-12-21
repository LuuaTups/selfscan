'use client';

import { useState } from 'react';
import { Favicon } from './ui';
import { IconCheck, IconLock } from './icons';
import { useSeen } from './useSeen';

// One sample find: sealed, then open, then the bonus. The same made-up person as in the hero.
// The find is an archived page, so its exact link really is the saved copy. The takedown shows Whitepages on purpose:
// it takes opt-outs by email, so the report really has this button for it (lib/fixes.ts → email).

const FIELDS = [
  ['Cached Snapshot', 'March 2018', 58],
  ['What It Says', 'Old bio, past city', 82],
  ['Old Handle', 'alex.mercer94', 52],
  ['Context', 'Deleted in 2019', 70],
] as const;
const PROOF = [
  ['See What Exists', 'Free', 'The site and the kind of thing it holds.'],
  ['See Exactly What It Is', 'Right away', 'The link, the saved copy and what it gives away.'],
  ['Wipe It, If You Want', 'Optional', 'Press send, then check that the link is dead.'],
];

function Column({ title, aside, children, className = '' }: { title: string; aside: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div className={`min-w-0 py-7 lg:px-8 lg:py-9 ${className}`}>
      <div className="flex h-6 items-center justify-between gap-3">
        <h3 className="whitespace-nowrap text-[17px] font-medium tracking-tight">{title}</h3>
        {aside}
      </div>
      {children}
    </div>
  );
}

const row = 'hairline-t grid h-[52px] grid-cols-[124px_1fr] items-center gap-3 text-[14px]';

export function InsideReport() {
  const [sent, setSent] = useState(false);
  const [ref, seen] = useSeen<HTMLDivElement>();
  return (
    <div>
      <div className="hairline-t grid max-lg:divide-y max-lg:divide-white/[.08] lg:grid-cols-[1fr_1fr_1.22fr] lg:divide-x lg:divide-white/[.08]">
        <Column title="Free Preview" aside={<span className="flex items-center gap-2 text-[13px] text-mute">Sealed <IconLock size={16} /></span>} className="lg:pl-0!">
          <dl className="mt-5">
            {FIELDS.map(([k, , w]) => (
              <div key={k} className={row}>
                <dt className="text-mute">{k}</dt>
                <dd>
                  <span className="sr-only">sealed</span>
                  <span className="redact block h-[16px]" style={{ width: `${w}%` }} aria-hidden />
                </dd>
              </div>
            ))}
          </dl>
        </Column>

        <Column
          title="Unlocked Discovery"
          aside={
            <span className="flex items-center gap-2 text-[13px] text-mute">
              <Favicon domain="web.archive.org" size={16} /> Wayback
            </span>
          }
        >
          <div ref={ref}>
            <dl className="mt-5">
              {FIELDS.map(([k, v], i) => (
                <div key={k} className={row}>
                  <dt className="text-mute">{k}</dt>
                  <dd className="text-[16px] font-medium">
                    {/* The bar slides off when the table scrolls into view. Without JS the value is simply there. */}
                    <span className={`inline-block rounded-[3px] ${seen ? 'declassify' : ''}`} style={{ '--bar-delay': `${0.7 + i * 0.14}s` } as React.CSSProperties}>
                      <span className="hit-trail m-0!">{v}</span>
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="hairline-t truncate pt-4 text-[13px] text-mute">
              Exact URL <span className="text-silver underline decoration-silver/35 underline-offset-4">web.archive.org/web/2018/alexmercer… ↗</span>
            </p>
          </div>
        </Column>

        <Column title="1-Click Takedown" aside={<span className="text-[13px] text-mute">Already written</span>} className="lg:pr-0!">
          <div className="mt-5 overflow-hidden rounded-xl border border-line-strong bg-surface">
            <dl className="px-4 text-[13.5px] sm:px-5">
              <div className="hairline-b flex gap-3 py-3"><dt className="w-14 shrink-0 text-mute">To</dt><dd className="min-w-0 truncate">privacyrequest@whitepages.com</dd></div>
              <div className="hairline-b flex gap-3 py-3"><dt className="w-14 shrink-0 text-mute">Subject</dt><dd className="min-w-0 truncate">Please remove my listing</dd></div>
            </dl>
            <p className="px-4 pb-4 pt-3.5 text-[14px] leading-relaxed text-silver sm:px-5">This listing is about me. Please remove it from your site and stop selling my personal information.</p>
            <div className="px-4 pb-4 sm:px-5 sm:pb-5">
              <button type="button" onClick={() => setSent(!sent)} aria-pressed={sent} className={`min-h-[46px]! text-[15px]! ${sent ? 'btn-ghost text-positive-ink!' : 'btn-primary'}`}>
                {sent ? (
                  <>
                    <IconCheck size={17} /> Request sent
                  </>
                ) : (
                  'Send takedown request'
                )}
              </button>
            </div>
          </div>
        </Column>
      </div>

      <ol className="hairline-t grid max-lg:divide-y max-lg:divide-white/[.08] lg:grid-cols-[1fr_1fr_1.22fr] lg:divide-x lg:divide-white/[.08]">
        {PROOF.map(([t, day, note]) => (
          <li key={t} className="py-5 lg:px-8 lg:py-7 lg:first:pl-0 lg:last:pr-0">
            <div>
              <p className="flex items-baseline justify-between gap-3 text-[16px] font-medium tracking-tight">
                <span>{t}</span>
                <span className="num shrink-0 text-[12px] font-normal text-mute">{day}</span>
              </p>
              <p className="mt-1 text-[14px] leading-snug text-mute">{note}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="hairline-t pt-5 text-[13px] leading-relaxed text-mute">Example for a made-up person. Reports link to the real page but never print phone numbers, emails or street addresses. You send each takedown yourself; sites that don&apos;t take email get a direct link to the removal page and the steps. Most answer within days, some take a few weeks.</p>
    </div>
  );
}
