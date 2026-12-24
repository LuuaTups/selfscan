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
/** A stored match: where and what kind only. Its title and link stay sealed (lib/scanlive.ts). */
type Hit = { id: string; category: string; sourceName: string; sourceDomain: string; breach?: boolean; possible?: boolean };
type Person = { id: string; location: string | null; headline: string | null; hits: number };
/** The counts of the results page (lib/outcome.ts), sent when the scan is done. */
type Summary = { found: number; images: number; breaches: number; brokers: number; /** people-search sites to check: never counted as found */ directories?: number };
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

/** The newest finds listed while the scan runs. */
const LIVE_ROWS = 4;

/** The same kind names as the sealed rows on the results page (lib/view.ts → badgeOf), from the source and category alone. */
function kindLabel(h: Hit) {
  const kind = h.breach ? 'Breach exposure' : h.category === 'broker' ? 'Broker index' : h.category === 'photo' ? 'Cached photo' : h.sourceDomain === 'web.archive.org' ? 'Archived page' : h.category === 'mention' ? 'Web trace' : 'Public profile';
  return h.possible ? `${kind}, possible match` : kind;
}

/** A bar of a different length per find, from its id only. */
function barWidth(id: string) {
  let n = 7;
  for (const c of id) n = (n * 31 + c.charCodeAt(0)) % 9973;
  return 28 + (n % 36);
}

const EMPTY: Snap ={ status: 'scanning', progress: { done: 0, total: 0 }, sources: [], hits: [], people: [], photos: 0, summary: null, next: null };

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
  /**
   * Final: the results page's own number. While it runs: every match stored so far, the moment it is stored, before other
   * people's are dropped. Not tied to the source rows below: those are revealed at a steady pace and a match on an ordinary
   * website belongs to the open-web row, which is often the last one in, so counting them kept this at 0 for most of the scan.
   */
  const final = allShown ? snap.summary : null;
  const raw = snap.hits;
  const hitCount = final ? final.found : raw.length;
  const scanPct = allShown ? 100 : total ? Math.min(99, Math.round((shown / total) * 100)) : 0;
  const holding = !released && snap.status !== 'failed' && scanPct > HOLD_AT;
  const pct = holding ? HOLD_AT : scanPct;
  const complete = allShown && !holding;
  const checking = snap.sources.filter((s) => !revealed.includes(s)).slice(0, 2);
  // The ticker names only sources the scan has actually started on, never ones still queued.
  const active = checking.some((s) => s.status !== 'queued') ? checking.filter((s) => s.status !== 'queued') : checking.slice(0, 1);
  // The newest real finds, while the scan runs. Once it is done the results page's own numbers take over.
  const latest = allShown ? [] : raw.slice(-LIVE_ROWS).reverse();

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
  const sofar = { images: snap.photos, breaches: raw.filter((h) => h.breach).length, brokers: raw.filter((h) => h.category === 'broker' && !h.breach).length };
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
        <h1 className="display text-[clamp(30px,8.8vw,38px)] sm:text-[52px]">
          {failed ? 'Scan paused' : allShown ? (hitCount ? 'This is public right now' : 'First pass complete') : focus ? LOOKING[focus] : 'Pulling everything public on you'}
        </h1>
        {byEmail && !failed && (
          <p className="mt-2 truncate text-[14px] leading-snug text-mute">
            {allShown ? 'Target scanned:' : 'Target:'} <span className="num text-silver">{name}</span>
          </p>
        )}
        <div className="mx-auto mt-2 max-w-[min(300px,31dvh)] sm:max-w-[460px] lg:mx-0 lg:max-w-[500px]">
          <ExposureMap name={name} sources={mapSources} scanning={!allShown && !failed} />
        </div>
      </div>

      <div className="min-w-0">
        <div className="mt-3 flex items-end justify-between text-[14px] tabular-nums text-mute lg:mt-0">
          <span>
            {allShown ? total : shown}/{total || '…'} sources checked
          </span>
          <span className="font-display text-[26px] leading-none text-ink">{pct}%</span>
        </div>
        <div className="mt-2.5 h-[2px] overflow-hidden bg-surface-3" role="progressbar" aria-label="Scan progress" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-ink transition-[width] duration-500 ease-out" style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-5" aria-live="off">
          <p className="flex items-end gap-2.5">
            <span className={`numeral text-[76px] ${hitCount ? 'text-danger' : 'text-mute'}`}>{hitCount}</span>
            <span className="font-display text-[24px] leading-none text-silver">
              {allShown ? `public trace${hitCount === 1 ? '' : 's'} exposed` : `raw match${hitCount === 1 ? '' : 'es'} so far`}
            </span>
          </p>
          {final && !hitCount && !!final.directories && (
            <p className="mt-2 text-[15px] leading-snug text-silver">
              {final.directories} people-search {final.directories === 1 ? 'site' : 'sites'} to check: none matched you yet, but {final.directories === 1 ? 'it' : 'they'} could still list you.
            </p>
          )}
          <dl className="mt-5 border-b border-line">
            {tally.map((t) => (
              <div key={t.label} className="ledger-row py-2!">
                <dt className="text-[15px] leading-tight text-silver">{t.label}</dt>
                <dd key={t.n} className={`font-display text-[23px] leading-none ${t.n ? `animate-tab ${t.hot ? 'text-danger-ink' : 'text-warn-ink'}` : 'text-dim'}`}>{t.n}</dd>
              </div>
            ))}
          </dl>
        </div>
        {/* Fixed height, so nothing below moves while the names change */}
        {!failed && (
          <div className="border-b border-line pb-3 pt-4">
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
                    <span className="text-[12px] tabular-nums text-dim" aria-hidden>{i + 1}/{STAGES.length}</span>
                  </li>
                );
              })}
            </ol>
            <p className="mt-3 truncate text-[13px] leading-snug text-mute">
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

        {/* Real finds as they are stored, newest first: the site and kind only. Their content opens on the results page. */}
        {!allShown && !failed && started && (
          <section aria-label="Latest finds" className="border-b border-line pb-2 pt-4">
            <p className="flex items-baseline justify-between gap-3 text-[13px] leading-snug text-mute">
              <span>Latest finds</span>
              {raw.length > LIVE_ROWS && <span className="tabular-nums text-dim">newest {LIVE_ROWS} of {raw.length}</span>}
            </p>
            {latest.length ? (
              <ul className="mt-1 divide-y divide-line">
                {latest.map((h) => (
                  <li key={h.id} className="animate-rise flex h-11 items-center gap-3">
                    <Favicon domain={h.sourceDomain} size={17} />
                    <span className="min-w-0 flex-1 truncate text-[15px]">
                      <b className="font-medium">{h.breach ? h.sourceName : `Match on ${h.sourceName}`}</b>
                      <span className={`text-[13.5px] ${h.breach || h.category === 'broker' ? 'text-danger-ink' : 'text-mute'}`}> · {kindLabel(h)}</span>
                    </span>
                    <span className="redact h-2.5! shrink-0 max-[359px]:hidden" style={{ width: `${barWidth(h.id)}px` }} role="img" aria-label="sealed until your results open" />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-2.5 text-[14px] leading-snug text-dim">Nothing found so far.</p>
            )}
          </section>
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
            <div className="mt-4 border-l border-danger py-1 pl-5">
              <p className="font-medium">The scan hit a problem.</p>
              <button className="btn-ghost mt-3" onClick={() => location.reload()}>
                Try again
              </button>
            </div>
          ))}

        <ul className="divide-y divide-line border-b border-line" aria-label="Sources checked">
          {!allShown &&
            !failed &&
            checking.map((s) => (
              <li key={`c-${s.id}`} className="flex h-11 items-center gap-3">
                <Favicon domain={s.domain} size={17} />
                <span className="flex-1 truncate text-[15px] text-mute">{s.name}</span>
                <Spinner className="h-3.5 w-3.5 text-mute" />
              </li>
            ))}
          {[...revealed].reverse().map((s) => (
            <li key={s.id} className="animate-rise flex h-11 items-center gap-3">
              <Favicon domain={s.domain} size={17} />
              <span className="flex-1 truncate text-[15px]">{s.name}</span>
              {s.hits > 0 ? <span className={`text-[14px] tabular-nums ${isBrokerSource(s.id) ? 'text-danger-ink' : 'text-warn-ink'}`}>{s.hits} {allShown ? 'exposed' : s.hits === 1 ? 'match' : 'matches'}</span> : <span className="text-[14px] text-dim">checked</span>}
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
      <p className="animate-rise flex items-center gap-2 border-b border-line py-4 text-[15px]">
        <IconCheck size={16} className="text-silver" /> Link sent: you can open your results on any device.
      </p>
    );
  return (
    <form onSubmit={save} className="animate-rise border-b border-line py-5">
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
      <label className="mt-2 flex items-center gap-2 text-[13px] text-mute">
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
