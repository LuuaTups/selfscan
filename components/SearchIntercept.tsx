'use client';

import { useEffect, useRef, useState } from 'react';
import { IconAt, IconImage } from './icons';
import { SafariBar } from './Safari';
import { Favicon } from './ui';
import { useSeen } from './useSeen';

// The homepage's sample search: the quiet first page of Google, then what a deep scan digs up for the same email address.
// Alex Mercer is made up (said so under the window). We show how many addresses a record holds, never an address.

const EMAIL = 'alex.mercer94@gmail.com';
const SURFACE = [
  { domain: 'linkedin.com', site: 'LinkedIn', path: 'linkedin.com › in › alex-mercer', title: 'Alex Mercer | LinkedIn', text: 'Austin, Texas · 214 connections. View the full profile on LinkedIn.' },
];

/** Amber = old trails, crimson = exposed records and photos. */
const BURIED = [
  {
    icon: <Favicon domain="web.archive.org" size={16} />,
    site: 'Wayback Archive',
    year: '2018',
    tag: 'Archived',
    title: 'Deleted portfolio & old bio still frozen online',
    text: <>Shows <b className="hit-trail">this email</b> and <b className="hit-trail">past city</b></>,
    record: false,
  },
  {
    icon: <IconAt size={15} className="text-warn-ink" />,
    site: 'Cached Forum Thread',
    year: '2019',
    tag: 'Old handle',
    title: 'Old handle alex.mercer94 linked back to a real name',
    text: <>Across <b className="hit-trail">4 public posts</b></>,
    record: false,
  },
  {
    icon: <Favicon domain="whitepages.com" size={16} />,
    site: 'Public People Record',
    year: null,
    tag: 'Exposed',
    title: 'Full address history, age, and 3 family members',
    text: <><b className="hit-broker">Exposed publicly</b>, no login needed</>,
    record: true,
  },
  {
    icon: <IconImage size={15} className="text-danger-ink" />,
    site: 'Indexed Photo Cache',
    year: null,
    tag: 'Photos',
    title: '4 old tagged photos still searchable',
    text: <>From <b className="hit-broker">forgotten accounts</b></>,
    record: true,
  },
];

const SURFACE_HITS = 1;
const BURIED_HITS = 14;
/** The buried hits as ticks in the bottom strip: old trails first, then records and photos. */
const TRAILS = 8;

export function SearchIntercept() {
  const [deep, setDeep] = useState(false);
  const touched = useRef(false);
  const [ref, seen] = useSeen<HTMLDivElement>(0.4);

  // Opens on the quiet page, then digs once when the window is in view and stays there. Any tap takes over.
  useEffect(() => {
    if (!seen || touched.current) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = setTimeout(() => !touched.current && setDeep(true), still ? 0 : 1500);
    return () => clearTimeout(t);
  }, [seen]);

  function pick(v: boolean) {
    touched.current = true;
    setDeep(v);
  }

  return (
    <div ref={ref} className="min-w-0">
      <section aria-label={`Example: a search for ${EMAIL}, a made-up person`} className="relative overflow-hidden rounded-2xl border border-line-strong bg-surface">
        <div className="hairline-b bg-surface-2">
          <SafariBar url={EMAIL} />
          <div className="px-3 pb-3 sm:px-4">
            <div role="group" aria-label="Search depth" className="relative grid grid-cols-2 rounded-lg border border-line bg-bg p-[3px]">
              <span
                aria-hidden
                className={`absolute inset-y-[3px] left-[3px] w-[calc(50%-3px)] rounded-[4px] bg-surface-3 transition-transform duration-300 ease-out ${deep ? 'translate-x-full' : ''}`}
              />
              {([['Surface Google', false], ['Mirror Deep Scan', true]] as const).map(([label, v]) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={deep === v}
                  onClick={() => pick(v)}
                  className={`relative h-10 whitespace-nowrap rounded-[8px] text-[13px] font-medium max-[359px]:text-[11px] transition-colors duration-300 ${deep === v ? 'text-ink' : 'text-mute hover:text-silver'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Both pages share one grid cell, so the window never changes height. */}
        <div className="morph relative grid">
          <div inert={deep} aria-hidden={deep} className={`col-start-1 row-start-1 flex flex-col px-4 transition-[opacity,translate] sm:px-6 ${deep ? '-translate-y-3 opacity-0 duration-300' : 'translate-y-0 opacity-100 delay-200 duration-500'}`}>
            <ul>
              {SURFACE.map((r) => (
                <li key={r.site} className="hairline-b py-5">
                  <div className="flex items-center gap-3">
                    <span className="grid w-5 shrink-0 place-items-center"><Favicon domain={r.domain} size={16} /></span>
                    <div className="min-w-0 leading-tight">
                      <p className="truncate text-[13.5px] text-ink">{r.site}</p>
                      <p className="mt-0.5 truncate text-[12px] text-mute">{r.path}</p>
                    </div>
                  </div>
                  <p className="mt-2 text-[17px] leading-[1.35] tracking-tight text-ink sm:text-[18.5px]">{r.title}</p>
                  <p className="mt-1 text-[13.5px] leading-[1.55] text-mute">{r.text}</p>
                </li>
              ))}
            </ul>
            <p className="my-auto py-6 text-center text-[17px] leading-snug text-mute">
              <span className="block text-[22px] font-medium tracking-tight text-ink">Looks clean, right?</span>
              <span className="mt-2 block text-[14px]">Page 1 hides the rest.</span>
            </p>
          </div>

          <ul inert={!deep} aria-hidden={!deep} className="col-start-1 row-start-1 px-4 sm:px-6">
            {BURIED.map((r, i) => (
              <li
                key={r.site}
                className={`hairline-b py-3.5 transition-[opacity,translate,filter] ease-[cubic-bezier(.2,.8,.2,1)] last:border-0 sm:py-4 ${deep ? 'translate-y-0 opacity-100 blur-none duration-700' : 'translate-y-4 opacity-0 blur-[6px] duration-200'}`}
                style={{ transitionDelay: deep ? `${250 + i * 190}ms` : '0ms' }}
              >
                <div className="flex items-center gap-2.5">
                  <span className="grid w-5 shrink-0 place-items-center">{r.icon}</span>
                  <p className="min-w-0 flex-1 truncate text-[13.5px] text-silver">
                    {r.site}
                    {r.year && <span className="num ml-2 text-[12px] text-mute">{r.year}</span>}
                  </p>
                  <span className={`flex shrink-0 items-center gap-1.5 text-[12.5px] font-medium ${r.record ? 'text-danger-ink' : 'text-warn-ink'}`}>
                    {r.tag}
                  </span>
                </div>
                <p className="mt-1.5 text-[16px] leading-[1.3] tracking-tight text-ink sm:text-[17.5px]">{r.title}</p>
                <p className="mt-1 text-[13.5px] leading-[1.5] text-mute">{r.text}</p>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-center gap-4 border-t border-white/[.09] bg-surface-2 px-4 py-3 sm:px-6">
          <p className="flex shrink-0 items-baseline gap-2" aria-live="polite">
            <span className="sr-only">{deep ? `Mirror found: ${BURIED_HITS} buried hits` : `Surface search: ${SURFACE_HITS} result`}</span>
            <span className="text-[13.5px] text-mute" aria-hidden>{deep ? 'Mirror found:' : 'Surface search:'}</span>
            <span className="num count-live text-[26px] font-medium leading-none tracking-tighter" style={{ '--n': deep ? BURIED_HITS : SURFACE_HITS } as React.CSSProperties} aria-hidden />
            <span className={`text-[13.5px] font-medium ${deep ? 'text-ink' : 'text-mute'}`} aria-hidden>{deep ? 'buried hits' : 'result'}</span>
          </p>
          <span className="morph ml-auto flex h-4 items-stretch gap-[3px] sm:gap-1" aria-hidden>
            {Array.from({ length: BURIED_HITS }, (_, i) => (
              <span
                key={i}
                className={`w-[3px] transition-colors duration-300 ${deep ? (i < TRAILS ? 'bg-warn-ink' : 'bg-danger') : i < SURFACE_HITS ? 'bg-silver' : 'bg-white/[.12]'}`}
                style={{ transitionDelay: deep ? `${250 + i * 55}ms` : '0ms' }}
              />
            ))}
          </span>
        </div>
      </section>
      <p className="mt-3.5 text-center text-[12.5px] leading-relaxed text-mute">Alex Mercer is made up, and so are these hits. Yours come from what is really public and traces back to your email.</p>
    </div>
  );
}
