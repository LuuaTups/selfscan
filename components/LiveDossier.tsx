'use client';

import { useRef, useState } from 'react';
import { scoreLabel } from './ScoreGauge';
import { Favicon } from './ui';

// The homepage's sample report. A fictional person, always labelled EXAMPLE; blocked-out values are solid bars or
// dots, never made-up details. Broker names are real sites the scan checks.

/** Solid black bar, width in ch. */
const Bar = ({ w }: { w: number }) => <span className="redact" style={{ width: `${w}ch` }} aria-hidden />;

type Row = { domain: string; name: string; fields: [string, React.ReactNode][]; note?: string };

const BROKERS: Row[] = [
  { domain: 'spokeo.com', name: 'Spokeo', fields: [['Home city', <Bar key="c" w={9} />], ['Relatives', <Bar key="r" w={8} />]] },
  { domain: 'whitepages.com', name: 'Whitepages', fields: [['Home city', <Bar key="c" w={9} />], ['Phone', '(•••) •••-••••']] },
  { domain: 'beenverified.com', name: 'BeenVerified', fields: [['Home city', <Bar key="c" w={9} />], ['Age', <Bar key="g" w={4} />]] },
  { domain: 'radaris.com', name: 'Radaris', fields: [['Home city', <Bar key="c" w={9} />], ['Relatives', <Bar key="r" w={10} />]] },
];
const ACCOUNTS: Row[] = [
  { domain: 'myspace.com', name: 'Myspace', fields: [['Profile', <Bar key="p" w={12} />], ['Old posts', <Bar key="o" w={8} />]] },
  { domain: 'pinterest.com', name: 'Pinterest', fields: [['Boards', <Bar key="b" w={10} />], ['Profile', <Bar key="p" w={7} />]] },
  { domain: 'flickr.com', name: 'Flickr', fields: [['Photos', <Bar key="f" w={13} />]] },
];
const PLAN: { step: string; time: string; ready?: boolean }[] = [
  { step: 'Email the Whitepages opt-out', time: 'Email ready', ready: true },
  { step: 'Opt out of Spokeo', time: '~5 min' },
  { step: 'Opt out of BeenVerified', time: '~5 min' },
  { step: 'Remove the Radaris profile', time: '~10 min' },
  { step: 'Close the old Myspace account', time: '~3 min' },
];

const TABS = ['Overview', 'Data brokers', 'Old accounts', 'Fix plan'] as const;

/**
 * Callouts on the sample. xl: a rail on the right edge, each level with what it points to. Smaller: a legend under the card.
 * `tab` = where a tap goes; `on` = the tabs where its target is on screen (otherwise it dims).
 */
const NOTES = [
  { big: '78/100', small: 'High Exposure', tab: 0, on: [0, 1, 2, 3], top: 'xl:top-[60px]', dot: 'bg-danger', line: 'bg-danger', box: 'border-danger/50 bg-[#1d1016]', ink: 'text-danger-ink' },
  { big: '1-click opt-out', small: 'email ready', tab: 3, on: [0, 1, 2, 3], top: 'xl:top-[121px]', dot: 'bg-positive', line: 'bg-positive', box: 'border-positive/45 bg-[#0e1a19]', ink: 'text-positive' },
  { big: '4 broker sites', small: 'listing home city', tab: 1, on: [0, 1], top: 'xl:top-[188px]', dot: 'bg-silver', line: 'bg-silver', box: 'border-silver/40 bg-surface-2', ink: 'text-silver' },
];

function Rows({ rows, broker = false }: { rows: Row[]; broker?: boolean }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.name} className="flex items-start gap-3 py-3">
          <span className="mt-0.5 grayscale"><Favicon domain={r.domain} size={18} /></span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-[14px] font-medium">
              {r.name}
              <span className={`h-1.5 w-1.5 rounded-full ${broker ? 'bg-danger shadow-[0_0_8px_rgba(239,35,60,.8)]' : 'bg-warn-ink'}`} />
              <span className={`num ml-auto text-[11px] ${broker ? 'text-danger-ink' : 'text-warn-ink'}`}>FOUND</span>
            </p>
            <dl className="num mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-mute">
              {r.fields.map(([k, v]) => (
                <div key={k} className="flex items-center gap-1.5">
                  <dt>{k}</dt>
                  <dd className="text-silver"><span className="sr-only">hidden</span>{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function LiveDossier() {
  const [tab, setTab] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKey(e: React.KeyboardEvent) {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (tab + step + TABS.length) % TABS.length;
    setTab(next);
    tabs.current[next]?.focus();
  }

  return (
    <div className="relative min-w-0 xl:pr-[84px]">
    <section aria-label="Example report" className="relative overflow-hidden rounded-3xl border border-line-strong bg-surface/90 shadow-[0_40px_90px_-40px_rgba(0,0,0,1),inset_0_1px_0_rgba(255,255,255,.06)] backdrop-blur-md transition-[border-color,box-shadow] duration-500 before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:z-10 before:h-px before:bg-[linear-gradient(90deg,transparent_4%,rgba(243,246,249,.55)_38%,rgba(243,246,249,.18)_70%,transparent_96%)] hover:border-silver/30 hover:shadow-[0_40px_90px_-40px_rgba(0,0,0,1),0_0_44px_-18px_rgba(223,229,235,.28),inset_0_1px_0_rgba(255,255,255,.08)]">
      <div className="flex h-10 items-center justify-between border-b border-line px-4 sm:px-5">
        <p className="eyebrow">Case file · Sample</p>
        <span className="num rounded border border-line-strong px-1.5 py-0.5 text-[10px] tracking-[0.12em] text-silver">EXAMPLE</span>
      </div>

      <div className="flex items-center gap-3 px-4 pt-4 sm:gap-4 sm:px-5">
        <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full border border-danger/40 bg-surface-3">
          <svg viewBox="0 0 56 56" className="h-full w-full blur-[3px]" aria-hidden>
            <circle cx="28" cy="21" r="9.5" fill="#7d8793" />
            <path d="M8 58c0-14 9-21 20-21s20 7 20 21" fill="#5b6470" />
          </svg>
        </span>
        <div className="min-w-0 overflow-hidden">
          <p className="text-[17px] font-medium leading-tight">
            <span className="whitespace-nowrap">Jordan M<Bar w={4} /></span>
          </p>
          <p className="num mt-1 whitespace-nowrap text-[12px] text-mute">
            Age <Bar w={2} /> · <Bar w={5} />
          </p>
        </div>
        <div className="num ml-auto shrink-0 rounded-lg border border-danger/35 bg-danger/10 px-2.5 py-1.5 text-right">
          <p className="text-[19px] font-medium leading-none text-ink">78<span className="text-[12px] text-mute"> / 100</span></p>
          <p className="mt-1 text-[10px] uppercase tracking-[0.08em] text-danger-ink">{scoreLabel(78)}</p>
        </div>
      </div>

      <div role="tablist" aria-label="Example report sections" onKeyDown={onKey} className="mt-4 grid grid-cols-[auto_auto_auto_auto] border-y border-line px-2 sm:px-3">
        {TABS.map((t, i) => (
          <button
            key={t}
            ref={(el) => { tabs.current[i] = el; }}
            id={`sample-tab-${i}`}
            role="tab"
            type="button"
            aria-selected={tab === i}
            aria-controls="sample-panel"
            tabIndex={tab === i ? 0 : -1}
            onClick={() => setTab(i)}
            className={`relative h-11 whitespace-nowrap px-1.5 text-[13px] font-medium transition-colors duration-200 after:absolute after:inset-x-1.5 after:-bottom-px after:h-[2px] after:rounded-full after:bg-silver after:transition-[scale,opacity] after:duration-300 after:ease-out ${tab === i ? 'text-ink after:scale-x-100 after:opacity-100' : 'text-mute after:scale-x-0 after:opacity-0 hover:text-silver'}`}
          >
            {t}
          </button>
        ))}
      </div>

      <div id="sample-panel" role="tabpanel" aria-labelledby={`sample-tab-${tab}`} key={tab} className="animate-tab min-h-[340px] lg:min-h-[304px] px-4 py-2 sm:px-5">
        {tab === 0 && (
          <ul className="divide-y divide-line text-[14px]">
            {[
              ['Data brokers', '4 sites', 'list a home city'],
              ['Old accounts', '3 found', 'still public'],
              ['Photos', '4 sites', 'show a face'],
              ['Mentions', '2 pages', 'name them'],
            ].map(([k, n, s], i) => (
              <li key={k} className="flex items-center gap-3 py-[17px]">
                <span className={`h-1.5 w-1.5 rounded-full ${i === 0 ? 'bg-danger shadow-[0_0_8px_rgba(239,35,60,.8)]' : 'bg-warn-ink'}`} />
                <span className="flex-1">{k}</span>
                <span className="num text-[13px] text-silver">{n}</span>
                <span className="w-[104px] text-right text-[12px] text-mute">{s}</span>
              </li>
            ))}
            <li className="flex items-center gap-3 py-3 text-[13px] text-mute">
              <span className="flex-1">A recruiter, a date or a scammer needs</span>
              <span className="num text-silver">one search</span>
            </li>
          </ul>
        )}
        {tab === 1 && <Rows rows={BROKERS} broker />}
        {tab === 2 && <Rows rows={ACCOUNTS} />}
        {tab === 3 && (
          <ol className="divide-y divide-line text-[14px]">
            {PLAN.map((p, i) => (
              <li key={p.step} className="flex items-center gap-3 py-3">
                <span className="num text-[12px] text-dim">0{i + 1}</span>
                <span className="flex-1">{p.step}</span>
                <span className={`num text-[12px] ${p.ready ? 'text-positive' : 'text-mute'}`}>{p.time}</span>
              </li>
            ))}
            <li className="flex items-center gap-3 py-3 text-[13px] text-mute">
              <span className="flex-1">Score after the full plan</span>
              <span className="num text-silver">78 → <span className="text-positive">12</span></span>
            </li>
          </ol>
        )}
      </div>
      <p className="border-t border-line px-4 py-3 text-[12px] leading-snug text-mute sm:px-5">A made-up person. Yours is built from what is really public about you.</p>
    </section>

      <ul className="mt-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-1 xl:m-0 xl:block" aria-label="What the example shows">
        {NOTES.map((n) => (
          <li key={n.big} className={`flex items-center ${n.tab === 3 ? 'order-last' : ''} transition-opacity duration-300 xl:absolute xl:right-[-66px] xl:w-[166px] ${n.top} ${n.on.includes(tab) ? '' : 'xl:opacity-30'}`}>
            {/* Leader line: starts on the target inside the frame, ends at the pill */}
            <span className="relative hidden h-px w-4 shrink-0 xl:block" aria-hidden>
              <span className={`absolute inset-0 ${n.line}`} />
              <span className={`absolute -left-[3px] -top-[3px] h-[7px] w-[7px] rounded-full ring-2 ring-bg ${n.dot}`} />
            </span>
            <button
              type="button"
              onClick={() => setTab(n.tab)}
              className={`flex min-h-11 w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-[13px] leading-tight shadow-[0_16px_36px_-14px_rgba(0,0,0,1)] transition-[filter] hover:brightness-125 xl:h-[52px] ${n.box}`}
            >
              <span className={`h-2 w-2 shrink-0 rounded-full xl:hidden ${n.dot}`} aria-hidden />
              <span>
                <span className={`font-medium xl:block ${n.ink}`}>{n.big}</span> <span className="text-ink xl:block">{n.small}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
