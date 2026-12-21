'use client';

import { isEmail } from '@/lib/target';
import { useEffect, useMemo, useState } from 'react';
import type { Finding } from '@/lib/search/types';
import { optOutMail, type Fix } from '@/lib/fixes';
import { exposureScore, isBreach, isCoverage, matched } from '@/lib/scoring';
import { FindingCard } from '@/components/Findings';
import { Favicon } from '@/components/ui';
import { IconCheck, IconChevron, IconMail, IconOpen, IconPrint } from '@/components/icons';
import { track } from '@/components/track';
import { BRAND } from '@/lib/config';

/** When this element's black bar slides off (see .declassify in globals.css). */
const bar = (ms: number) => ({ ['--bar-delay' as string]: `${ms}ms` }) as React.CSSProperties;

type Group = { label: string; items: (Finding & { fix: Fix })[] };

/** Leaked passwords first, sites without a match last. In between the easiest removal still open: a page to open first, real removals (brokers, old accounts) before privacy settings, then the quickest. */
function nextWin(items: Group['items']) {
  const rank = (f: Group['items'][number]) => (f.signal === 'password_breach' ? -9 : isCoverage(f) ? 9 : 0) + (f.fix.url ? 0 : 2) + (f.category === 'broker' || f.category === 'old_account' ? 0 : 1);
  return [...items].sort((a, b) => rank(a) - rank(b) || a.fix.minutes - b.fix.minutes)[0] ?? null;
}

/** Where a row's main link goes: a page that takes the result down, or (for live profiles) the site's privacy settings. */
const linkLabel = (f: Finding) => (f.category === 'social' ? 'Open privacy page' : 'Open removal page');

const RING = 2 * Math.PI * 42;

/** Share of findings ticked as removed. */
function ProgressRing({ pct, done, total }: { pct: number; done: number; total: number }) {
  return (
    <div className="relative h-[104px] w-[104px] shrink-0" role="progressbar" aria-label="Findings removed" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r="42" fill="none" stroke="var(--color-surface-3)" strokeWidth="7" />
        <circle
          cx="50"
          cy="50"
          r="42"
          fill="none"
          stroke="var(--color-positive)"
          strokeWidth="7"
          strokeLinecap="round"
          className="ring-fill"
          strokeDasharray={RING}
          strokeDashoffset={RING * (1 - pct / 100)}
          opacity={pct ? 1 : 0}
        />
      </svg>
      <span className="num absolute inset-0 grid place-items-center text-[23px] font-medium tracking-tighter">
        <span>
          {pct}
          <span className="text-[13px] text-mute">%</span>
        </span>
      </span>
    </div>
  );
}

/**
 * The paid report: the dossier header (SEALED → DECLASSIFIED right after paying, black bars sliding off), progress + first win, the fix plan.
 * children = the score block, shown beside the first win.
 * Every finding has its own steps and link; ticking "Done" lowers the projected score right away.
 */
export function UnlockReveal({ scanId, caseId, name, isNew: fresh, groups, fixedIds, children }: { scanId: string; caseId: string; name: string; isNew: boolean; groups: Group[]; fixedIds: string[]; children?: React.ReactNode }) {
  // Fixed at mount: the URL loses ?new=1 below and a later refresh must not cut the animation short or replay it.
  const [isNew] = useState(fresh);
  const [fixed, setFixed] = useState(() => new Set(fixedIds));
  const [saveError, setSaveError] = useState(false);
  const all = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const found = matched(all).length;
  const now = exposureScore(all);
  const current = exposureScore(all.filter((f) => !fixed.has(f.id)));
  const best = exposureScore(all.filter((f) => (isBreach(f) || (f.category !== 'broker' && f.category !== 'old_account')) && !fixed.has(f.id)));

  useEffect(() => {
    if (!isNew) return;
    const url = new URL(location.href);
    for (const k of ['new', 'purchase', 'payment_intent', 'payment_intent_client_secret', 'redirect_status']) url.searchParams.delete(k);
    history.replaceState(null, '', url.toString()); // refresh won't replay the animation
    try {
      navigator.vibrate?.([30, 50, 80]); // Android; iOS ignores it
    } catch {}
  }, [isNew]);

  // On paper every removal step is open, whichever way printing was started. Afterwards the page is as it was.
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    let title = '';
    const before = () => {
      if (opened.length) return;
      opened = [...document.querySelectorAll<HTMLDetailsElement>('details[data-fix]:not([open])')];
      opened.forEach((d) => (d.open = true));
      title = document.title;
      document.title = `${BRAND} dossier ${caseId}`; // the suggested PDF file name
    };
    const after = () => {
      opened.forEach((d) => (d.open = false));
      opened = [];
      if (title) document.title = title;
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, [caseId]);

  const mark = (id: string, done: boolean) =>
    setFixed((prev) => {
      const next = new Set(prev);
      if (done) next.add(id);
      else next.delete(id);
      return next;
    });

  function toggle(id: string) {
    const done = !fixed.has(id);
    setSaveError(false);
    mark(id, done);
    track('fix_toggle', { done }, scanId);
    fetch(`/api/scans/${scanId}/fix`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ findingId: id, done }) })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
      })
      .catch(() => {
        mark(id, !done); // not saved: put it back instead of showing progress that a reload would undo
        setSaveError(true);
      });
  }

  const doneCount = all.filter((f) => fixed.has(f.id)).length;
  const pct = all.length ? Math.round((doneCount / all.length) * 100) : 0;
  const win = nextWin(all.filter((f) => !fixed.has(f.id)));
  let i = 0;
  return (
    <>
      <header className="card mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-4 overflow-hidden p-4 sm:p-6">
        <div className="min-w-0">
          <p className="num text-[12px] text-mute">{caseId}</p>
          <h1 className={`display mt-1.5 rounded [overflow-wrap:anywhere] ${isEmail(name) ? 'text-[22px] sm:text-[32px]' : 'text-[28px] sm:text-[40px]'} ${isNew ? 'declassify' : ''}`}>{name}</h1>
          <p className={`mt-2 inline-block rounded text-[14px] text-mute ${isNew ? 'declassify' : ''}`} style={bar(1250)}>
            {found ? `${found} result${found === 1 ? '' : 's'}, every source open` : 'No page tied to you'}{found < all.length && ` · ${all.length - found} sites to rule out`}
          </p>
        </div>
        <div className="flex items-center gap-x-6 max-sm:w-full max-sm:flex-row-reverse max-sm:justify-between">
        <button
          type="button"
          onClick={() => {
            track('report_print', {}, scanId);
            window.print();
          }}
          className="btn-ghost min-h-11! w-auto! shrink-0 px-3.5! text-[14px]! print:hidden"
        >
          <IconPrint size={17} /> Print / Save PDF <span className="-ml-1 max-sm:hidden">Dossier</span>
        </button>
        <div className="relative mr-2 grid place-items-center max-sm:ml-1">
          {isNew && (
            <span className="stamp stamp-sealed absolute text-[12px]! sm:text-[15px]! text-danger-ink" aria-hidden>
              Sealed
            </span>
          )}
          <span className={`stamp stamp-open text-[12px]! sm:text-[15px]! text-positive ${isNew ? 'stamp-open-new' : ''}`}>Declassified</span>
        </div>
        </div>
      </header>

      <div className="mt-3 grid items-start gap-3 lg:grid-cols-[1.25fr_1fr] lg:gap-4">
        <div className="grid gap-3">
          {all.length === 0 && (
            <section className="card flex gap-3 p-4 sm:p-6">
              <IconCheck size={22} className="shrink-0 text-positive" />
              <div>
                <h2 className="text-[18px] font-medium">Nothing we could tie to you</h2>
                <p className="mt-1 text-[14px] leading-relaxed text-mute">We found no public page that clearly belongs to you, so there is nothing to remove.</p>
              </div>
            </section>
          )}
          {all.length > 0 && (
            <section className="card p-4 sm:p-6" aria-label="Fix progress">
              <div className="flex items-center gap-5 sm:gap-6">
                <ProgressRing pct={pct} done={doneCount} total={all.length} />
                <div className="min-w-0 flex-1" aria-live="polite">
                  <p className="text-[21px] font-medium leading-tight tracking-tight">
                    <span className={`num ${doneCount ? 'text-positive' : ''}`}>{doneCount}</span> of <span className="num">{all.length}</span> done
                  </p>
                  <p className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[15px] text-mute">
                    {doneCount ? (
                      <>
                        <span>
                          Score now <b className="num font-medium text-positive">~{current}</b>
                        </span>
                        <span>
                          was <span className="num">{now}</span>
                        </span>
                        {now > current && <span className="pill-positive">-{now - current} pts</span>}
                      </>
                    ) : (
                      <span>
                        Score now <b className="num font-medium text-ink">{now}</b>. Tick off your first fix to bring it down.
                      </span>
                    )}
                  </p>
                </div>
              </div>
              {saveError && (
                <p className="mt-3 text-sm text-danger-ink" role="alert">
                  That didn&apos;t save. Check your connection and try again.
                </p>
              )}
            </section>
          )}

          {win ? (
            <section className="card border-silver/40! p-4 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-medium text-silver">{doneCount ? 'Next quick win' : 'First win'}</h2>
                <span className="num text-[12px] text-mute">~{win.fix.minutes} min</span>
              </div>
              <p className="mt-2.5 flex items-center gap-2.5 text-[21px] font-medium leading-snug tracking-tight">
                <Favicon key={win.sourceDomain} domain={win.sourceDomain} size={22} /> {win.fix.action}
              </p>
              <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-[15px] leading-relaxed text-mute">
                {win.fix.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              <div className="mt-5 grid gap-2 sm:grid-cols-2 print:hidden">
                {(win.fix.url ?? win.url) && (
                  <a
                    href={win.fix.url ?? win.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    onClick={() => track('fix_link', { domain: win.sourceDomain, from: 'first_win' }, scanId)}
                    className="btn-primary"
                  >
                    {win.fix.url ? linkLabel(win) : 'Open the page'} <IconOpen size={17} />
                  </a>
                )}
                <button
                  onClick={() => {
                    track('first_win_done', { domain: win.sourceDomain, done: doneCount + 1, total: all.length }, scanId);
                    toggle(win.id);
                  }}
                  className="btn-ghost min-h-[54px]!"
                >
                  Mark as done
                </button>
                {win.fix.email && (
                  <a href={optOutMail(win.fix.email, name, win.url)} onClick={() => track('fix_link', { domain: win.sourceDomain, from: 'email' }, scanId)} className="btn-ghost sm:col-span-2">
                    <IconMail size={17} /> Send opt-out email
                  </a>
                )}
              </div>
            </section>
          ) : (
            all.length > 0 && (
              <section className="card flex gap-3 p-4 sm:p-6">
                <IconCheck size={22} className="shrink-0 text-positive" />
                <div>
                  <h2 className="text-[18px] font-medium">All {all.length} marked as done</h2>
                  <p className="mt-1 text-[14px] leading-relaxed text-mute">Sites can take a few weeks to drop a listing. If one is still up after that, untick it below and repeat the steps.</p>
                </div>
              </section>
            )
          )}
        </div>

        <div className="grid gap-3">{children}</div>
      </div>

      {all.length > 0 && (
      <section className="mt-12 md:mt-16">
        <h2 className="text-[26px] font-medium leading-tight tracking-tight sm:text-[34px]">Your fix plan</h2>
        <p className="mt-2 max-w-[60ch] text-[16px] leading-relaxed text-mute">
          {doneCount ? (
            <>
              Score now <b className="num font-medium text-positive">~{current}</b> (was <span className="num">{now}</span>).
            </>
          ) : (
            <>Start with leaked passwords, then data-broker listings and old accounts: they weigh the most.</>
          )}{' '}
          {best < current && <>{doneCount ? 'Finish the listings and old accounts and it drops to about' : 'Clearing the listings and old accounts alone takes you to about'} <span className="num text-silver">{best}</span>.</>}
        </p>
        <p className="mt-1.5 max-w-[68ch] text-[13px] leading-relaxed text-mute">Tick an item when you&apos;ve done it and your projected score updates. Opt-outs usually take effect within days to a few weeks.</p>
      </section>
      )}

      <div className="mt-7 grid grid-cols-1 gap-x-3 gap-y-9 md:grid-cols-2">
        {groups.map((g) => (
          <section key={g.label} className={`min-w-0 ${g.items.length > 1 ? 'md:col-span-2' : ''}`}>
            <h3 className="mb-3 flex items-baseline gap-2 text-[17px] font-medium">
              {g.label} <span className="num text-[13px] text-mute">{g.items.length}</span>
            </h3>
            <div className={`grid grid-cols-1 items-start gap-3 ${g.items.length > 1 ? 'md:grid-cols-2' : ''}`}>
              {g.items.map((f) => {
                const done = fixed.has(f.id);
                return (
                  <div key={f.id} className={`rounded-2xl ${isNew ? 'declassify' : ''}`} style={bar(Math.min(1400 + i++ * 110, 3400))}>
                    <FindingCard f={f} showLink className={done ? 'border-positive/30!' : ''}>
                      <details data-fix className="group mt-3 border-t border-line pt-1">
                        <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-[14px] font-medium text-silver">
                          <span className="flex-1">{f.fix.action}</span>
                          {done ? <span className="pill-positive"><IconCheck size={12} /> {isBreach(f) || isCoverage(f) ? 'Done' : 'Removed'}</span> : <span className="num text-[12px] font-normal text-mute">~{f.fix.minutes} min</span>}
                          <IconChevron size={16} className="text-mute transition-transform group-open:rotate-90 print:hidden" />
                        </summary>
                        <ol className="mt-1 list-decimal space-y-1.5 pl-5 text-[14px] leading-relaxed text-mute">
                          {f.fix.steps.map((s) => (
                            <li key={s}>{s}</li>
                          ))}
                        </ol>
                        {f.fix.url && <p className="num mt-2 hidden text-[12px] text-mute [overflow-wrap:anywhere] print:block">{f.fix.url}</p>}
                        <div className="mb-1 mt-3.5 flex flex-wrap items-center gap-2 print:hidden">
                          {f.fix.email && (
                            <a href={optOutMail(f.fix.email, name, f.url)} onClick={() => track('fix_link', { domain: f.sourceDomain, from: 'email' }, scanId)} className="btn-ghost min-h-11! w-auto! px-3.5! text-[14px]!">
                              <IconMail size={16} className="text-mute" /> Send opt-out email
                            </a>
                          )}
                          {f.fix.url && (
                            <a
                              href={f.fix.url}
                              target="_blank"
                              rel="noopener noreferrer nofollow"
                              onClick={() => track('fix_link', { domain: f.sourceDomain }, scanId)}
                              className="btn-ghost min-h-11! w-auto! px-3.5! text-[14px]!"
                            >
                              {linkLabel(f)} <IconOpen size={16} className="text-mute" />
                            </a>
                          )}
                          <label className={`flex min-h-11 cursor-pointer items-center gap-2 px-2 text-[14px] ${done ? 'text-positive-ink' : ''}`}>
                            <input type="checkbox" checked={done} onChange={() => toggle(f.id)} className="h-5 w-5 accent-[var(--color-positive)]" />
                            Done
                          </label>
                        </div>
                      </details>
                    </FindingCard>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
