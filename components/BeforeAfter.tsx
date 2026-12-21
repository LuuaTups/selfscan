'use client';

import { useState } from 'react';
import { IconCheck } from './icons';

/** Crimson = exposed records and photos, amber = old trails. */
const ROWS = [
  ['Deleted 2018 bio', 'archived', 'text-warn-ink'],
  ['Old forum thread', 'indexed', 'text-warn-ink'],
  ['Whitepages record', 'public', 'text-danger-ink'],
  ['Spokeo record', 'public', 'text-danger-ink'],
  ['Tagged photo album', 'searchable', 'text-danger-ink'],
] as const;
const BEFORE = 78;
const AFTER = 12;

/** Newest on top. */
const NOTICES = [
  { title: 'New mention', day: 'Day 42', what: 'New archived mention surfaced', text: 'A 2017 comment under your old handle just turned up. The link is in your report.', tone: 'text-warn-ink' },
  { title: 'Old bio snapshot', day: 'Day 14', what: 'Takedown confirmed', text: 'The saved copy from 2018 no longer opens.', tone: 'text-positive-ink' },
  { title: 'People-search listing', day: 'Day 9', what: 'Removed', text: 'Name, age and 4 past addresses are gone.', tone: 'text-positive-ink' },
];

function Panel({ after }: { after: boolean }) {
  return (
    <div className={`h-full p-5 pb-14 sm:p-7 sm:pb-16 ${after ? 'bg-surface-2' : 'bg-surface'}`}>
      <div className={`flex items-end justify-between ${after ? 'flex-row-reverse' : ''}`}>
        <p className={after ? 'text-right' : ''}>
          <span className="num text-[64px] font-semibold leading-none tracking-tighter sm:text-[88px]">{after ? AFTER : BEFORE}</span>
          <span className={`mt-1 block text-[14px] font-medium ${after ? 'text-positive' : 'text-danger-ink'}`}>{after ? 'Protected' : 'Wide open'}</span>
        </p>
      </div>
      <ul className="mt-5 divide-y divide-white/[.08]">
        {ROWS.map(([r, status, tone]) => (
          <li key={r} className="flex h-12 items-center justify-between gap-3 text-[14px]">
            {/* Each side keeps its status next to its own edge, so it stays readable while the handle moves. */}
            {after ? (
              <>
                <span />
                <span className="flex items-center gap-3">
                  <span className="hidden text-mute line-through decoration-mute/60 min-[430px]:inline">{r}</span>
                  <span className="flex items-center gap-1.5 font-medium text-positive-ink"><IconCheck size={15} /> Removed</span>
                </span>
              </>
            ) : (
              <span className="flex items-center gap-3">
                {r}
                <span className={`hidden text-[13px] min-[430px]:inline ${tone}`}>{status}</span>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Draggable before/after of an example clean-up (a native range input, so touch, mouse and keyboard all work). */
export function BeforeAfter() {
  const [x, setX] = useState(56);
  return (
    <div className="grid items-center gap-12 lg:grid-cols-[1.45fr_1fr] lg:gap-14">
      <div className="relative touch-pan-y select-none overflow-hidden rounded-2xl border border-line-strong has-[input:focus-visible]:outline has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-silver">
        <Panel after />
        <div className="absolute inset-0 transition-[clip-path] duration-200 ease-out" style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }}>
          <Panel after={false} />
        </div>
        <div className="pointer-events-none absolute inset-y-0 w-px bg-silver transition-[left] duration-200 ease-out" style={{ left: `${x}%` }}>
          <span className="absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-accent text-accent-ink">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m8 7-5 5 5 5M16 7l5 5-5 5" /></svg>
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={x}
          onChange={(e) => setX(Number(e.target.value))}
          aria-label="Compare before and after the clean-up"
          aria-valuetext={x > 50 ? `Mostly before: score ${BEFORE}, wide open` : `Mostly after: score ${AFTER}, protected`}
          className="absolute inset-0 h-full w-full cursor-ew-resize touch-pan-y opacity-0"
        />
        {/* Above the range input, so a tap jumps to either end */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-between p-3 sm:p-5" role="group" aria-label="Show">
          {([['Before', 100], ['After', 0]] as const).map(([t, v]) => (
            <button key={t} type="button" aria-pressed={x === v} onClick={() => setX(v)} className="pointer-events-auto min-h-11 px-2 text-[13px] font-medium text-silver underline-offset-4 hover:underline aria-pressed:text-mute">
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="min-w-0">
        <ul aria-label="Example alerts" className="border-b border-line">
          {NOTICES.map((n) => (
            <li key={n.title} className="border-t border-line py-5">
              <p className="flex items-baseline justify-between gap-3 text-[16px] font-medium leading-tight tracking-tight">
                {n.title}
                <time className="num shrink-0 text-[12px] font-normal text-mute">{n.day}</time>
              </p>
              <p className="mt-1.5 text-[14px] leading-snug text-mute">
                <span className={n.tone}>{n.what}.</span> {n.text}
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-[14px] leading-relaxed text-mute">Cleanup is included and entirely optional. You send the requests, we give you the links and steps. With the full report, we run the scan again every month and email you when something new turns up.</p>
        <p className="mt-3 text-[13px] leading-relaxed text-mute">Made-up example. Removals usually take days, sometimes a few weeks.</p>
      </div>
    </div>
  );
}
