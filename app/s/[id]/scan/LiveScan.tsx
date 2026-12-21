'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Favicon, Spinner } from '@/components/ui';
import { IconCheck } from '@/components/icons';
import { adEvent } from '@/components/Ads';
import { trackBehavior } from '@/lib/analytics-client';
import type { Focus } from '@/lib/intents';
import { isEmail } from '@/lib/target';
import { ExposureMap, isBrokerSource, type MapSource } from './ExposureMap';

type Src = { id: string; name: string; domain: string; status: string; hits: number };
type Hit = { id: string; category: string; sourceName: string; sourceDomain: string; breach?: boolean };
type Person = { id: string; location: string | null; headline: string | null; hits: number };
/** The counts of the results page (lib/outcome.ts), sent when the scan is done. */
type Summary = { found: number; images: number; breaches: number; brokers: number };
type Snap = { status: 'created' | 'scanning' | 'done' | 'failed'; progress: { done: number; total: number }; sources: Src[]; hits: Hit[]; people: Person[]; photos: number; summary: Summary | null; next: 'results' | null; reason?: string | null };

const LOOKING: Record<Focus, string> = {
  photos: 'Looking for photos of you',
  accounts: 'Tracing accounts under your email',
  leaks: 'Checking your email against data leaks',
  chats: 'Searching old threads and comments',
  brokers: 'Checking who lists you',
};

/** What the scan is doing at a source, said plainly. */
const verb = (id: string) =>
  id === 'xposedornot' ? 'Checking known data breaches' : id === 'archive' ? 'Pulling cached pages' : PHOTO_SOURCES.has(id) ? 'Pulling indexed photos' : isBrokerSource(id) ? 'Querying people-search index' : PUBLIC_SOURCES.has(id) ? 'Searching open web' : 'Checking for open profiles';

/** The scan in four steps. A step is done once every source of its type is revealed; `fallback` (percent) counts only when the scan has no such source. */
const STAGES = [
  { label: 'Indexed photos & old avatars', fallback: 25 },
  { label: 'Open profiles & forgotten accounts', fallback: 50 },
  { label: 'Cached pages & public mentions', fallback: 75 },
  { label: 'People-search & data-broker indexes', fallback: 100 },
];
const PHOTO_SOURCES = new Set(['flickr', 'gravatar', 'gimages', 'imgur', 'deviantart', '500px']);
const PUBLIC_SOURCES = new Set(['web', 'google', 'news', 'medium', 'archive', 'pastebin']);
/** Which step a source belongs to; what is left after photos, public pages and brokers is social and old accounts. */
const stageOf = (id: string) => (PHOTO_SOURCES.has(id) ? 0 : PUBLIC_SOURCES.has(id) ? 2 : isBrokerSource(id) ? 3 : 1);

/** The progress bar waits here for the results-link email. Display only: the scan itself never waits. */
const HOLD_AT = 96;
/** No email given (skipped, or never asked): the bar moves on by itself after this long. */
const HOLD_MS = 12_000;
/** Time for the released bar to be seen reaching 100% before the results open. */
const RELEASE_MS = 600;

const EMPTY: Snap = { status: 'scanning', progress: { done: 0, total: 0 }, sources: [], hits: [], people: [], photos: 0, summary: null, next: null };

function upsert<T extends { id: string }>(list: T[], item: T) {
  const i = list.findIndex((x) => x.id === item.id);
  if (i === -1) list.push(item);
  else list[i] = item;
}

/**
 * Live data: Server-Sent Events, with an automatic switch to polling when nothing arrives
 * (some proxies buffer event streams) or the stream errors.
 */
function useLiveScan(scanId: string) {
  const [snap, setSnap] = useState<Snap>(EMPTY);
  useEffect(() => {
    let es: EventSource | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let got = false;
    let stopped = false;
    const state: Snap = { ...EMPTY, sources: [], hits: [], people: [] };
    const push = () => setSnap({ ...state, sources: [...state.sources], hits: [...state.hits], people: [...state.people] });

    const startPolling = () => {
      if (poll || stopped) return;
      es?.close();
      const tick = async () => {
        try {
          const r = await fetch(`/api/scans/${scanId}/status`, { cache: 'no-store' });
          if (!r.ok) return;
          const j = (await r.json()) as Snap;
          setSnap(j);
          if ((j.status === 'done' || j.status === 'failed') && poll) clearInterval(poll);
        } catch {}
      };
      tick();
      poll = setInterval(tick, 900);
    };

    try {
      es = new EventSource(`/api/scans/${scanId}/stream`);
      const on = <T,>(name: string, fn: (d: T) => void) =>
        es!.addEventListener(name, (e) => {
          got = true;
          fn(JSON.parse((e as MessageEvent).data));
          push();
        });
      on<Src>('source', (s) => upsert(state.sources, s));
      on<Hit>('hit', (h) => state.hits.push(h));
      on<Person>('person', (p) => upsert(state.people, p));
      on<number>('photos', (n) => (state.photos = n));
      on<Snap['progress']>('progress', (p) => (state.progress = p));
      on<Pick<Snap, 'next' | 'summary'>>('done', (d) => {
        state.status = 'done';
        state.summary = d.summary;
        state.next = d.next;
        es?.close();
      });
      on<{ reason?: string | null }>('failed', (d) => {
        state.status = 'failed';
        state.reason = d?.reason ?? null;
        es?.close();
      });
      es.onerror = () => {
        if (state.status !== 'done' && state.status !== 'failed') startPolling();
      };
    } catch {
      startPolling();
    }
    const fallback = setTimeout(() => !got && startPolling(), 4500);
    return () => {
      stopped = true;
      es?.close();
      if (poll) clearInterval(poll);
      clearTimeout(fallback);
    };
  }, [scanId]);
  return snap;
}

export function LiveScan({
  scanId,
  name,
  email,
  focus,
}: {
  scanId: string;
  name: string;
  /** Already known for an email scan, so it isn't asked for again. */
  email: string | null;
  /** The question the ad asked, repeated while its answer is looked up. */
  focus: Focus | null;
}) {
  const router = useRouter();
  const snap = useLiveScan(scanId);
  const [typing, setTyping] = useState(false);
  /** The bar may go past HOLD_AT: we have an email (always so for an email scan), or the wait is over. */
  const [released, setReleased] = useState(!!email);
  const [shownIds, setShownIds] = useState<string[]>([]);
  const leadSent = useRef(false);
  const startedAt = useRef<number | null>(null);
  const completed = useRef(false);

  // Tells the fallback in app/layout.tsx that this page is alive.
  useEffect(() => {
    document.documentElement.dataset.live = '1';
  }, []);

  useEffect(() => {
    startedAt.current ??= performance.now();
    if (snap.status !== 'done' || completed.current) return;
    completed.current = true;
    trackBehavior('scan_completed', { scanId, latency_ms: Math.round(performance.now() - startedAt.current), findings_count: snap.summary?.found ?? snap.hits.length });
  }, [snap.status, snap.summary, snap.hits.length, scanId]);

  // Sources are revealed one by one (real sources, real hit counts) so the scan can be followed.
  const done = useMemo(() => snap.sources.filter((s) => s.status === 'done'), [snap.sources]);
  // Kept by id, in reveal order: groups finish out of order, and a revealed source must never go back to "checking".
  const allShown = snap.status === 'done';
  const revealed = useMemo(() => {
    const inOrder = shownIds.flatMap((id) => done.find((s) => s.id === id) ?? []);
    return allShown ? [...inOrder, ...done.filter((s) => !shownIds.includes(s.id))] : inOrder; // done: everything at once
  }, [shownIds, done, allShown]);
  const shown = revealed.length;
  const nextId = done.find((s) => !shownIds.includes(s.id))?.id;
  useEffect(() => {
    if (!nextId) return;
    // A whole group of sources finishes at once: a short stagger while the scan is still running. It never holds up the end (allShown).
    const t = setTimeout(() => setShownIds((ids) => [...ids, nextId]), 40);
    return () => clearTimeout(t);
  }, [shown, nextId]);

  const total = Math.max(snap.sources.length, snap.progress.total);
  const revealedDomains = new Set(revealed.map((s) => s.domain));
  /** Final: the results page's own number. While it runs: raw matches, before other people's are dropped. */
  const final = allShown ? snap.summary : null;
  const hitCount = final ? final.found : revealed.reduce((a, s) => a + s.hits, 0);
  const scanPct = allShown ? 100 : total ? Math.min(99, Math.round((shown / total) * 100)) : 0;
  const holding = !released && snap.status !== 'failed' && scanPct > HOLD_AT;
  const pct = holding ? HOLD_AT : scanPct;
  const complete = allShown && !holding;
  const checking = snap.sources.filter((s) => !revealed.includes(s)).slice(0, 2);
  // The ticker names only sources the scan has actually started on, never ones still queued.
  const active = checking.some((s) => s.status !== 'queued') ? checking.filter((s) => s.status !== 'queued') : checking.slice(0, 1);
  // Findings on ordinary websites carry that site's own domain; the list shows those as "Web pages" / "News".
  const listedDomains = new Set(snap.sources.map((s) => s.domain));
  const webRevealed = revealed.some((s) => s.id === 'web' || s.id === 'news');
  const shownHits = snap.hits.filter((h) => (listedDomains.has(h.sourceDomain) ? revealedDomains.has(h.sourceDomain) : webRevealed));
  const earlyHit = snap.hits.find((h) => h.category === 'social' && revealedDomains.has(h.sourceDomain)) ?? null;

  useEffect(() => {
    if (!holding) return;
    const t = setTimeout(() => setReleased(true), HOLD_MS);
    return () => clearTimeout(t);
  }, [holding]);

  useEffect(() => {
    if (!complete || !snap.next || typing) return;
    const open = () => {
      window.scrollTo(0, 0); // start the next page at its top, not under the sticky header
      router.replace(`/s/${scanId}/${snap.next}`);
    };
    if (email) return open(); // never held
    const t = setTimeout(open, RELEASE_MS);
    return () => clearTimeout(t);
  }, [complete, snap.next, typing, router, scanId, email]);

  // Same reveal order as the list: a node lights up when its row appears.
  const checkingIds = new Set(checking.map((c) => c.id));
  const revealedIds = new Set(revealed.map((r) => r.id));
  const mapSources: MapSource[] = snap.sources.map((x) => ({
    id: x.id,
    name: x.name,
    hits: x.hits,
    state: revealedIds.has(x.id) || allShown ? (x.hits > 0 ? 'hit' : 'clear') : checkingIds.has(x.id) ? 'checking' : 'waiting',
  }));
  const failed = snap.status === 'failed';
  const stageDone = STAGES.map(({ fallback }, i) => {
    if (allShown) return true;
    const own = snap.sources.filter((s) => stageOf(s.id) === i);
    return own.length ? own.every((s) => revealedIds.has(s.id)) : scanPct >= fallback; // scanPct stays under 100 until every source is shown
  });
  // The highlighted step is the one the ticker's first source belongs to.
  const stageNow = active.length ? stageOf(active[0].id) : stageDone.indexOf(false);
  const started = snap.sources.length > 0;
  const byEmail = isEmail(name);
  // Same kinds and names as the figures on the results page. Photos are images, counted apart; the other three add up to the number above.
  const sofar = { images: snap.photos, breaches: shownHits.filter((h) => h.breach).length, brokers: shownHits.filter((h) => h.category === 'broker' && !h.breach).length };
  const { images, breaches, brokers } = final ?? sofar;
  const tally = [
    { label: 'Indexed photos', n: images, hot: false },
    { label: 'Data breaches', n: breaches, hot: true },
    { label: 'Broker listings', n: brokers, hot: true },
    { label: 'Profiles & other pages', n: Math.max(0, hitCount - breaches - brokers), hot: false },
  ];

  return (
    <div className="grid gap-x-14 pt-5 md:pt-10 lg:grid-cols-[1.05fr_1fr]">
      <div className="min-w-0 lg:sticky lg:top-[84px] lg:self-start">
        <h1 className="text-center text-[clamp(20px,6.1vw,26px)] font-medium leading-tight tracking-tight sm:text-[34px] lg:text-left">
          {failed ? 'Scan paused' : allShown ? (hitCount ? 'This is public right now' : 'First pass complete') : focus ? LOOKING[focus] : 'Pulling everything public on you'}
        </h1>
        {byEmail && !failed && (
          <p className="mt-1.5 truncate text-center text-[13px] leading-snug text-mute lg:text-left">
            {allShown ? 'Target scanned:' : 'Target:'} <span className="text-silver">{name}</span>
          </p>
        )}
        <div className="mx-auto mt-2 max-w-[min(300px,31dvh)] sm:max-w-[460px] lg:mx-0 lg:max-w-[500px]">
          <ExposureMap name={name} sources={mapSources} scanning={!allShown && !failed} />
        </div>
      </div>

      <div className="min-w-0">
        <div className="num mt-3 flex items-end justify-between text-[12px] text-mute lg:mt-0">
          <span>
            {allShown ? total : shown}/{total || '…'} sources checked
          </span>
          <span className="text-[14px] text-ink">{pct}%</span>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-label="Scan progress" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-silver transition-[width] duration-500 ease-out" style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-3 rounded-xl border border-line-strong bg-surface p-3.5" aria-live="off">
          <p className="flex items-end gap-2.5">
            <span className={`num text-[44px] font-medium leading-[.85] tracking-tighter ${hitCount ? 'text-danger-ink' : 'text-mute'}`}>{hitCount}</span>
            <span className="pb-px text-[15px] font-medium leading-tight tracking-tight">
              {allShown ? `public trace${hitCount === 1 ? '' : 's'} exposed` : `raw match${hitCount === 1 ? '' : 'es'} so far`}
            </span>
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 border-t border-line pt-1.5">
            {tally.map((t) => (
              <div key={t.label} className="flex items-center justify-between gap-2 py-1.5">
                <dt className="text-[13px] leading-tight text-mute">{t.label}</dt>
                <dd key={t.n} className={`num text-[17px] font-medium leading-none ${t.n ? `animate-tab ${t.hot ? 'text-danger-ink' : 'text-warn-ink'}` : 'text-dim'}`}>{t.n}</dd>
              </div>
            ))}
          </dl>
        </div>
        {/* Fixed height, so nothing below moves while the names change */}
        {!failed && (
          <div className="mt-3 rounded-xl border border-line bg-surface px-3.5 pb-2.5 pt-3">
            <ol className="space-y-1.5" aria-label="Scan stages">
              {STAGES.map(({ label }, i) => {
                const state = stageDone[i] ? 'done' : i === stageNow ? 'now' : 'next';
                return (
                  <li key={label} aria-current={state === 'now' ? 'step' : undefined} className="flex h-5 items-center gap-3">
                    <span className="relative grid h-3.5 w-3.5 shrink-0 place-items-center" aria-hidden>
                      {state === 'done' ? (
                        <IconCheck size={14} className="text-positive-ink" />
                      ) : (
                        <>
                          {state === 'now' && <span className="animate-pulse-dot absolute inset-0 rounded-full bg-warn-ink/30" />}
                          <span className={`h-1.5 w-1.5 rounded-full ${state === 'now' ? 'bg-warn-ink' : 'bg-surface-3'}`} />
                        </>
                      )}
                    </span>
                    <span className={`min-w-0 flex-1 truncate text-[14px] leading-tight transition-colors duration-300 ${state === 'now' ? 'font-medium text-ink' : state === 'done' ? 'text-mute' : 'text-dim'}`}>
                      {label}
                      {state === 'done' && <span className="sr-only"> (done)</span>}
                    </span>
                    <span className="num text-[11px] text-dim" aria-hidden>{i + 1}/{STAGES.length}</span>
                  </li>
                );
              })}
            </ol>
            <p className="num mt-2.5 truncate border-t border-line pt-2.5 text-[12px] leading-tight text-mute">
              {allShown && holding
                ? hitCount
                  ? 'All in. Add your email, or wait a moment…'
                  : 'All in. Your results open in a moment…'
                : allShown
                  ? `File compiled from ${total} sources`
                  : active.length
                    ? `${verb(active[0].id)}: ${active.map((s) => s.name).join(', ')}…`
                    : started
                      ? 'Every source is in. Matching results to you…'
                      : 'Opening the source list…'}
            </p>
          </div>
        )}
        {complete && snap.next && (
          <button onClick={() => router.replace(`/s/${scanId}/${snap.next}`)} className="btn-primary animate-rise mt-4">
            {hitCount ? `See all ${hitCount} exposed traces` : 'See your results'}
          </button>
        )}

        {earlyHit && (
          <div className="animate-rise card mt-3 flex items-center gap-3 p-4">
            <Favicon domain={earlyHit.sourceDomain} size={22} />
            <p className="flex-1 text-[15px]">
              <b className="font-medium">Match on {earlyHit.sourceName}.</b> <span className="text-mute">Open to anyone, no login.</span>
            </p>
            <span className="h-1.5 w-1.5 rounded-full bg-warn-ink" />
          </div>
        )}

        {!email && hitCount > 0 && (
          <EmailCard
            scanId={scanId}
            onTyping={setTyping}
            onSent={() => {
              setTyping(false);
              setReleased(true);
              if (!leadSent.current) {
                leadSent.current = true;
                adEvent('Lead', { scanId });
              }
            }}
          />
        )}

        {failed &&
          (snap.reason === 'busy' ? (
            <BusyCard scanId={scanId} known={email} />
          ) : (
            <div className="mt-4 rounded-2xl border border-danger/40 bg-danger/10 p-4">
              <p className="font-medium">The scan hit a problem.</p>
              <button className="btn-ghost mt-3" onClick={() => location.reload()}>
                Try again
              </button>
            </div>
          ))}

        <ul className="num mt-4 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface" aria-label="Sources checked">
          {!allShown &&
            !failed &&
            checking.map((s) => (
              <li key={`c-${s.id}`} className="flex h-11 items-center gap-3 px-4">
                <Favicon domain={s.domain} size={17} />
                <span className="flex-1 truncate text-[13px] text-mute">{s.name}</span>
                <Spinner className="h-3.5 w-3.5 text-mute" />
              </li>
            ))}
          {[...revealed].reverse().map((s) => (
            <li key={s.id} className="animate-rise flex h-11 items-center gap-3 px-4">
              <Favicon domain={s.domain} size={17} />
              <span className="flex-1 truncate text-[13px]">{s.name}</span>
              {s.hits > 0 ? <span className={`text-[13px] font-medium ${isBrokerSource(s.id) ? 'text-danger-ink' : 'text-warn-ink'}`}>{s.hits} {allShown ? 'exposed' : s.hits === 1 ? 'match' : 'matches'}</span> : <span className="text-[13px] text-dim">checked</span>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Asked while they wait: the link is the service; reminders only with the unticked opt-in. */
function EmailCard({ scanId, onTyping, onSent }: { scanId: string; onTyping: (on: boolean) => void; onSent: () => void }) {
  const [email, setEmail] = useState('');
  const [optIn, setOptIn] = useState(false);
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'error'>('idle');
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setState('busy');
    const r = await fetch(`/api/scans/${scanId}/contact`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, optIn }) });
    setState(r.ok ? 'sent' : 'error');
    if (r.ok) onSent();
  }
  if (state === 'sent')
    return (
      <p className="animate-rise card mt-3 flex items-center gap-2 p-4 text-sm">
        <IconCheck size={16} className="text-silver" /> Link sent: you can open your results on any device.
      </p>
    );
  return (
    <form onSubmit={save} className="animate-rise card mt-3 p-4">
      <p className="text-[16px] font-medium">Get your results link by email</p>
      <p className="mt-0.5 text-[13px] text-mute">In-app browsers forget pages. The link reopens your results on any device.</p>
      <div className="mt-2 flex gap-2">
        <input
          type="email"
          inputMode="email"
          autoComplete="email"
          aria-label="Your email"
          placeholder="you@email.com"
          value={email}
          onFocus={() => onTyping(true)}
          onBlur={() => !email && onTyping(false)}
          onChange={(e) => setEmail(e.target.value)}
          className="field h-11 min-w-0 flex-1 px-3!"
        />
        <button disabled={state === 'busy'} className="btn-ghost min-h-11! w-auto! shrink-0">
          Email me
        </button>
      </div>
      <label className="mt-2 flex items-center gap-2 text-[12px] text-mute">
        <input type="checkbox" checked={optIn} onChange={(e) => setOptIn(e.target.checked)} className="h-4 w-4 accent-[var(--color-accent)]" />
        Also tell me if new results appear and before my results are deleted
      </label>
      {state === 'error' && <p className="mt-1 text-[12px] text-danger-ink">Check your email address.</p>}
    </form>
  );
}

/** Search is out of capacity right now: honest message + "email me when it's ready" (the scan is retried automatically). */
function BusyCard({ scanId, known }: { scanId: string; known: string | null }) {
  const [email, setEmail] = useState(known ?? '');
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'error'>('idle');
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setState('busy');
    const r = await fetch(`/api/scans/${scanId}/contact`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, optIn: false, notifyReady: true }) });
    setState(r.ok ? 'sent' : 'error');
  }
  return (
    <div className="card mt-4 p-4">
      <p className="text-[17px] font-medium">We&apos;re getting a lot of scans right now</p>
      {state === 'sent' ? (
        <p className="mt-2 flex items-center gap-2 text-[15px]">
          <IconCheck size={16} className="text-silver" /> Got it: we&apos;ll email you as soon as your results are ready.
        </p>
      ) : (
        <form onSubmit={save}>
          <p className="mt-1 text-[15px] text-mute">{known ? 'Tap the button' : 'Leave your email'} and we&apos;ll finish your scan and send you the link, usually within the hour.</p>
          <div className="mt-3 flex gap-2">
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              aria-label="Your email"
          placeholder="you@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="field h-11 min-w-0 flex-1 px-3!"
            />
            <button disabled={state === 'busy'} className="btn-ghost min-h-11! w-auto! shrink-0">
              Email me
            </button>
          </div>
          {state === 'error' && <p className="mt-1 text-[12px] text-danger-ink">Check your email address.</p>}
        </form>
      )}
    </div>
  );
}
