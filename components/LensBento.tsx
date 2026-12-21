'use client';

import { useRef, useState } from 'react';
import { Art } from './Art';
import { SafariBar } from './Safari';
import { Favicon } from './ui';

// One made-up person (the same as in the hero), three layers of what is buried. Crimson = exposed records and photos, amber = old trails.

const LENSES = [
  { name: 'Forgotten Past', line: 'Comments from 2016, the page you deleted, the bio you cringe at. Archives kept their own copies.', img: 'scene-recruiter', crop: 'object-[38%_0%] brightness-[1.9]' },
  { name: 'Hidden Photos & Handles', line: 'The handle in your email links the apps you forgot. Someone can find it on their phone in 10 seconds, before you even meet.', img: 'scene-phone-check', crop: 'object-[38%_30%] brightness-[1.25]' },
  { name: 'Exposed Records & Links', line: 'Past addresses, relatives and phone history, all in one file you never knew was public.', img: 'scene-shadow-profile', crop: 'object-[2%_0%] brightness-[1.7] lg:object-[70%_0%]' },
] as const;

/** The one device frame, reshaped per lens. Percentages and pixels interpolate, so it morphs instead of swapping. */
const FRAME = [
  'w-[90%] h-[396px] translate-y-[62px] rounded-[14px] border border-white/[.12]',
  'w-[276px] h-[524px] rounded-[50px] border-[3px] border-[#6d6f76]',
  'w-[94%] h-[416px] translate-y-[46px] rounded-[4px] border border-white/[.16] lg:w-[64%] lg:translate-x-[14%] lg:translate-y-0 lg:h-[440px]',
];

function Past() {
  const rows = [
    { domain: 'web.archive.org', title: 'Alex Mercer: portfolio and bio', text: 'Saved copy from March 2018', who: 'Wayback Machine', note: 'Deleted, still online' },
    { domain: 'reddit.com', title: 'alex.mercer94: “ok hear me out…”', text: '4 posts and 11 replies, 2019', who: 'Old thread', note: 'Cringe, still indexed' },
    { domain: 'wordpress.com', title: 'Comment by Alex Mercer, Austin', text: 'On a blog last updated in 2016', who: 'Blog comment', note: 'Signed with full name' },
  ];
  return (
    <div className="flex h-full flex-col bg-[#101116]">
      <SafariBar url="alex.mercer94@gmail.com" className="hairline-b shrink-0 bg-[linear-gradient(180deg,#2a2c34,#202229)]" />
      <ul className="flex flex-1 flex-col justify-center px-4 sm:px-6">
        {rows.map((r) => (
          <li key={r.who} className="hairline-b grid items-center gap-x-4 gap-y-2 py-3.5 last:border-0 sm:grid-cols-[1fr_auto] sm:py-5">
            <div className="flex min-w-0 items-start gap-3">
              <span className="mt-0.5"><Favicon domain={r.domain} size={18} /></span>
              <div className="min-w-0">
                <p className="truncate text-[15px] leading-snug text-[#c9d5ec] sm:text-[16px]">{r.title}</p>
                <p className="mt-0.5 truncate text-[12.5px] text-mute">{r.text}</p>
              </div>
            </div>
            {/* The margin note, tied to its result by a short rule */}
            <p className="flex items-center gap-2.5 pl-[30px] text-[12.5px] leading-tight sm:w-[176px] sm:pl-0">
              <span className="h-px w-5 shrink-0 bg-current text-warn-ink sm:w-7" aria-hidden />
              <span>
                <span className="text-mute sm:block">{r.who} </span>
                <span className="font-medium text-warn-ink">{r.note}</span>
              </span>
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Phone() {
  return (
    <div className="relative flex h-full flex-col rounded-[47px] border-[7px] border-black bg-[#0d0e12] text-ink shadow-[inset_0_0_0_1px_rgba(255,255,255,.07)]">
      <div className="flex h-11 shrink-0 items-center justify-between px-6 pt-1.5 text-[13px] font-semibold" aria-hidden>
        <span>7:52</span>
        <span className="absolute left-1/2 top-[9px] h-[25px] w-[82px] -translate-x-1/2 rounded-full bg-black shadow-[inset_0_0_0_1px_rgba(255,255,255,.04)]">
          <span className="absolute right-[8px] top-[8px] h-[9px] w-[9px] rounded-full bg-[radial-gradient(circle_at_35%_35%,#2c3550,#0a0c12_70%)]" />
        </span>
        <span className="flex items-center gap-1.5">
          <svg width="16" height="11" viewBox="0 0 16 11" fill="currentColor"><rect y="7" width="3" height="4" rx=".8" /><rect x="4.3" y="5" width="3" height="6" rx=".8" /><rect x="8.6" y="2.5" width="3" height="8.5" rx=".8" /><rect x="12.9" width="3" height="11" rx=".8" /></svg>
          <svg width="23" height="11" viewBox="0 0 23 11" fill="none"><rect x=".5" y=".5" width="19" height="10" rx="3" stroke="currentColor" opacity=".45" /><rect x="2" y="2" width="13" height="7" rx="1.6" fill="currentColor" /><path d="M21 3.8v3.4c.8-.3 1.3-1 1.3-1.7S21.8 4.1 21 3.8Z" fill="currentColor" opacity=".5" /></svg>
        </span>
      </div>
      <div className="px-4 pt-3">
        <p className="flex h-10 items-center gap-2 rounded-full bg-white/[.08] px-3.5 text-[14px]">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="text-mute" aria-hidden><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
          <span className="truncate">alex.mercer94@gmail.com</span>
        </p>
      </div>
      <div className="flex flex-1 flex-col justify-evenly px-4 pb-1">
        <div>
          <p className="text-[12px] text-mute">Old username</p>
          <p className="mt-1 text-[16px] leading-tight text-[#c9d5ec]">alex.mercer94</p>
          <p className="mt-1.5 text-[13px]"><b className="hit-trail">Linked across 4 forgotten apps</b></p>
        </div>
        <div className="hairline-t pt-3">
          <p className="flex items-center justify-between text-[12px] text-mute">Cached photos <span className="text-[13px] font-medium text-danger-ink">4 still searchable</span></p>
          <div className="mt-2 grid grid-cols-4 gap-1" aria-hidden>
            {['#5a4a3c,#1d1a1c', '#3c4a5a,#161a22', '#4d4453,#1a171f', '#42504a,#161c1b'].map((g, i) => (
              <span key={g} className="relative aspect-square overflow-hidden rounded-[6px]" style={{ background: `linear-gradient(${140 + i * 25}deg,${g})` }}>
                <svg viewBox="0 0 40 40" className="absolute inset-0 blur-[1.5px]" style={{ transform: `translateX(${[0, 4, -3, 2][i]}px) scale(${[1, 1.25, 0.9, 1.1][i]})` }}><circle cx="20" cy="17" r="6" fill="#c7b8ab" opacity=".75" /><path d="M7 42c0-11 6-16 13-16s13 5 13 16" fill="#0d0e12" opacity=".8" /></svg>
              </span>
            ))}
          </div>
        </div>
        <div className="hairline-t pt-3">
          <p className="text-[12px] text-mute">Dating bio, 2019</p>
          <p className="mt-1 text-[16px] leading-tight text-[#c9d5ec]">“Will trade secrets for tacos”</p>
          <p className="mt-1.5 text-[13px]"><b className="hit-trail">Profile never deleted</b></p>
        </div>
      </div>
      <span className="mx-auto mb-2 h-1 w-[96px] shrink-0 rounded-full bg-white/70" aria-hidden />
    </div>
  );
}

function Records() {
  const bar = (w: string) => <span className="redact" style={{ width: w }} aria-hidden />;
  const fields: [string, React.ReactNode, string, 'hit-broker' | 'hit-trail'][] = [
    ['Full Name', 'Alex Mercer', 'exposed', 'hit-broker'],
    ['Age', '31', 'exposed', 'hit-broker'],
    ['Past Addresses', bar('10ch'), '4 listed', 'hit-broker'],
    ['Relatives', bar('7ch'), '3 listed', 'hit-broker'],
    ['Phone History', bar('9ch'), '2 listed', 'hit-broker'],
    ['Old Username', 'alex.mercer94', 'linked', 'hit-trail'],
  ];
  return (
    <div className="num flex h-full flex-col bg-[#0c0d11] text-[12px] sm:text-[13px]">
      <div className="flex shrink-0 items-baseline justify-between gap-3 border-b border-white/15 px-4 py-4 sm:px-6">
        <p className="font-medium text-ink">people_search / TX</p>
        <p className="text-[12px] text-mute">1 of 1 records</p>
      </div>
      <table className="w-full flex-1 border-collapse">
        <tbody>
          {fields.map(([k, v, mark, hit]) => (
            <tr key={k} className="border-b border-white/[.08]">
              <th scope="row" className="whitespace-nowrap py-2 pl-4 pr-2 text-left font-normal text-mute sm:w-[34%] sm:pl-6">{k}</th>
              <td className="whitespace-nowrap py-2 pr-2 text-ink">{v}</td>
              <td className="whitespace-nowrap py-2 pr-4 text-right sm:pr-6"><span className={`${hit} m-0!`}>{mark}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="shrink-0 px-4 py-4 font-sans text-[13px] leading-snug text-mute sm:px-6">It started with one email address. Nobody asked Alex.</p>
    </div>
  );
}

const SCREENS = [Past, Phone, Records];

/** What is buried: three tabs on the left, one device on the right that reshapes into where each layer turns up. */
export function LensBento({ children }: { children: React.ReactNode }) {
  const [at, setAt] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKey(e: React.KeyboardEvent) {
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (at + step + LENSES.length) % LENSES.length;
    setAt(next);
    tabs.current[next]?.focus();
  }

  return (
    <div className="grid items-center gap-9 lg:grid-cols-[1fr_1.62fr] lg:gap-16">
      <div className="min-w-0">
        {children}
        <div role="tablist" aria-label="What is buried" aria-orientation="vertical" onKeyDown={onKey} className="hairline-b mt-8 lg:mt-12">
          {LENSES.map((l, i) => (
            <button
              key={l.name}
              ref={(el) => { tabs.current[i] = el; }}
              id={`lens-tab-${i}`}
              role="tab"
              type="button"
              aria-selected={at === i}
              aria-controls="lens-stage"
              tabIndex={at === i ? 0 : -1}
              onClick={() => setAt(i)}
              className="hairline-t group relative block w-full py-4 text-left before:absolute before:-top-px before:left-0 before:h-px before:w-full before:origin-left before:bg-silver before:transition-[scale] before:duration-700 before:ease-[cubic-bezier(.2,.8,.2,1)] before:scale-x-0 aria-selected:before:scale-x-100 lg:py-5"
            >
              <span className="flex items-baseline gap-5">
                <span className={`num text-[12px] transition-colors duration-300 ${at === i ? 'text-silver' : 'text-dim'}`}>0{i + 1}</span>
                <span className={`text-[20px] font-medium tracking-tight transition-colors duration-300 lg:text-[23px] ${at === i ? 'text-ink' : 'text-mute group-hover:text-silver'}`}>{l.name}</span>
              </span>
              <span className={`grid transition-[grid-template-rows,opacity] duration-500 ease-[cubic-bezier(.2,.8,.2,1)] ${at === i ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
                <span className="overflow-hidden">
                  <span className="block max-w-[34ch] pl-[34px] pt-2 text-[15px] leading-relaxed text-mute">{l.line}</span>
                </span>
              </span>
            </button>
          ))}
        </div>
      </div>

      <div id="lens-stage" role="tabpanel" aria-labelledby={`lens-tab-${at}`} className="morph stage relative isolate grid h-[564px] min-w-0 place-items-center overflow-hidden rounded-[20px] bg-[#0c0d12] lg:h-[620px]">
        {LENSES.map((l, i) => (
          <div key={l.img} className={`absolute inset-0 -z-10 transition-[opacity,scale] duration-1000 ease-out ${at === i ? 'scale-100 opacity-100' : 'scale-105 opacity-0'}`} aria-hidden>
            <Art name={l.img} sizes="(min-width: 1024px) 760px, 180vw" className={`h-full w-full ${l.crop}`} />
          </div>
        ))}
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(90%_80%_at_50%_30%,transparent_40%,rgba(10,11,15,.6)),linear-gradient(180deg,transparent_40%,rgba(10,11,15,.55))]" aria-hidden />

        <div
          className={`relative max-w-[94%] overflow-hidden bg-[#0d0e12] shadow-[0_50px_100px_-24px_rgba(0,0,0,.95),0_0_0_1px_rgba(0,0,0,.6),inset_0_1px_0_rgba(255,255,255,.1)] transition-[width,height,translate,border-radius,border-width,border-color] duration-700 ease-[cubic-bezier(.5,0,.1,1)] ${FRAME[at]}`}
        >
          {SCREENS.map((Screen, i) => (
            <div key={LENSES[i].name} inert={at !== i} aria-hidden={at !== i} className={`absolute inset-0 transition-opacity ${at === i ? 'opacity-100 delay-300 duration-400' : 'opacity-0 duration-150'}`}>
              <Screen />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
