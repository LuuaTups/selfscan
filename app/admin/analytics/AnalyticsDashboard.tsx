'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Spinner } from '@/components/ui';
import type { Range, SessionEvent, Summary } from '@/lib/analytics-summary';

const RANGES: [Range, string][] = [['24h', '24h'], ['7d', '7d'], ['30d', '30d'], ['all', 'All']];

const int = (n: number) => n.toLocaleString('en-US');
const pct = (n: number | null) => (n === null ? '–' : `${n}%`);
const words = (s: string) => s.replace(/_/g, ' ');
const duration = (s: number | null) => (s === null ? '–' : s < 60 ? `${Math.round(s)}s` : `${Math.floor(s / 60)}m ${Math.round(s % 60)}s`);

export function AnalyticsDashboard({ linkKey }: { /** Opened with ?key=: traded for the cookie, then taken out of the address bar. */ linkKey: string | null }) {
  const [range, setRange] = useState<Range>('7d');
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    request.current?.abort(); // only the newest answer counts
    const ctl = (request.current = new AbortController());
    setLoading(true);
    try {
      const r = await fetch(`/api/analytics/summary?range=${range}`, { cache: 'no-store', signal: ctl.signal, headers: linkKey ? { 'x-admin-key': linkKey } : undefined });
      if (r.status === 401) return location.reload(); // signed out: the page shows the login form
      if (!r.ok) throw new Error();
      setData((await r.json()) as Summary);
      setError(null);
    } catch {
      if (ctl.signal.aborted) return;
      setError('Could not load the numbers. Try Refresh.');
    }
    if (!ctl.signal.aborted) setLoading(false);
  }, [range, linkKey]);

  useEffect(() => {
    load();
    return () => request.current?.abort();
  }, [load]);

  useEffect(() => {
    if (!linkKey) return;
    fetch('/api/analytics/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: linkKey }) })
      .then((r) => r.ok && window.history.replaceState(null, '', '/admin/analytics'))
      .catch(() => {});
  }, [linkKey]);

  return (
    <div className="pb-20 pt-8 md:pt-12">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <h1 className="text-[26px] font-medium tracking-tight sm:text-[34px]">Mirror Analytics</h1>
        <div className="flex items-center gap-2">
          <div className="flex rounded-full border border-line-strong p-1" role="group" aria-label="Time range">
            {RANGES.map(([key, label]) => (
              <button
                key={key}
                onClick={() => setRange(key)}
                aria-pressed={range === key}
                className={`num h-9 rounded-full px-3 text-[13px] transition-colors sm:px-3.5 ${range === key ? 'bg-accent text-accent-ink' : 'text-mute hover:text-ink'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <button onClick={load} disabled={loading} className="btn-ghost min-h-11! w-[92px]! rounded-full! px-0! text-[13px]!">
            {loading ? <Spinner className="h-4 w-4" /> : 'Refresh'}
          </button>
        </div>
      </header>

      {error && <p role="alert" className="mt-5 rounded-xl border border-warn/50 bg-warn/10 px-4 py-3 text-[14px] text-warn-ink">{error}</p>}
      {data && (
        <div className={`transition-opacity ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
          <Kpis o={data.overview} />
          <Funnel steps={data.funnel} />
          {data.experiments.map((e) => <Experiment key={e.name} name={e.name} arms={e.variants} />)}
          <Breakdown
            title="Ad creatives"
            note="By utm_content. Percentages are shares of that creative’s sessions."
            head="Creative"
            empty="No sessions in this range."
            rows={data.attribution.map((r) => ({ ...r, name: r.utm_content }))}
          />
          <Breakdown
            title="Intent performance"
            note="By the pill used for the scan, or the last one tapped. “Check myself” is preselected, so its sessions are mostly people who scanned without choosing. To compare angles, look at unlocks, checkouts and purchases against scans."
            head="Intent"
            empty="No pill taps or scans in this range."
            rows={data.intents.map((r) => ({ ...r, name: r.label }))}
          />
          <CheckoutHealth rows={data.checkout_health} unlockToForm={data.unlock_to_form_ms} />
          <div className="grid lg:grid-cols-2 lg:gap-x-14">
            <Devices rows={data.devices} />
            <Ranked title="Unlock surfaces" empty="No unlock clicks yet." rows={data.top_triggers.surfaces.map((r) => ({ name: words(r.surface), ...r }))} />
          </div>
          <Ranked title="Blurred teasers" empty="No teaser clicks yet." rows={data.top_triggers.teasers.map((r) => ({ name: r.source, note: words(r.category), ...r }))} />
          <Sessions rows={data.recent_sessions} open={open} onOpen={setOpen} />
        </div>
      )}
      {!data && !error && <div className="flex h-[50dvh] items-center justify-center text-mute"><Spinner /></div>}
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="mt-12 min-w-0">
      <h2 className="text-[19px] font-medium tracking-tight">{title}</h2>
      {note && <p className="mt-1 text-[13px] leading-relaxed text-mute">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="border-t border-line py-4 text-[14px] text-mute">{children}</p>;

function Kpis({ o }: { o: Summary['overview'] }) {
  const items: [string, string][] = [
    ['Sessions', int(o.sessions)],
    ['Unique visitors', int(o.visitors)],
    ['Avg scroll depth', pct(o.avg_scroll_pct)],
    ['Avg time on page', duration(o.avg_time_sec)],
    ['Overall conversion', pct(o.conversion_rate)],
  ];
  return (
    <dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line lg:grid-cols-5">
      {items.map(([label, value]) => (
        <div key={label} className="bg-surface p-4 last:max-lg:col-span-2 sm:p-5">
          <dt className="text-[13px] text-mute">{label}</dt>
          <dd className="mt-2 text-[26px] font-medium leading-none tracking-tight text-ink sm:text-[30px]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Funnel({ steps }: { steps: Summary['funnel'] }) {
  return (
    <Section title="Conversion funnel" note="Sessions that reached each step. People who join mid-funnel, for example from an email link, can push a step over 100%.">
      <ol className="rounded-2xl border border-line bg-surface px-4 sm:px-5">
        {steps.map((s, i) => (
          <li
            key={s.key}
            title={`${s.label}: ${int(s.sessions)} sessions, ${s.overall_rate}% of all`}
            className="grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-2 border-t border-line py-3.5 first:border-0 md:grid-cols-[170px_1fr_64px_260px]"
          >
            <span className="text-[14px] text-ink"><span className="num mr-2.5 text-[12px] text-dim">{i + 1}</span>{s.label}</span>
            <span className="h-2.5 overflow-hidden rounded-r-[4px] bg-surface-3 max-md:order-3 max-md:col-span-2" aria-hidden>
              <span className="block h-full rounded-r-[4px] bg-silver transition-[width] duration-500" style={{ width: `${Math.min(100, s.overall_rate)}%` }} />
            </span>
            <span className="num text-right text-[15px] text-ink">{int(s.sessions)}</span>
            <span className="num flex justify-between gap-4 text-[12px] text-mute max-md:order-4 max-md:col-span-2 md:justify-end">
              {s.step_rate === null ? (
                <span>{i === 0 ? 'start' : '–'}</span>
              ) : (
                <>
                  <span className="whitespace-nowrap"><span className="text-silver">{pct(s.step_rate)}</span> of previous</span>
                  <span className="whitespace-nowrap md:w-[92px] md:text-right">{pct(s.drop_off)} lost</span>
                </>
              )}
            </span>
          </li>
        ))}
      </ol>
    </Section>
  );
}

const th = 'whitespace-nowrap pb-2 pl-4 text-right text-[12px] font-normal text-mute first:pl-0 first:text-left';
const td = 'num whitespace-nowrap border-t border-line py-2.5 pl-4 text-right text-[13px] text-silver';
const rowHead = 'max-w-[260px] truncate border-t border-line py-2.5 text-left text-[14px] font-normal text-ink';

/** A count with its share of the row's sessions behind it. */
const Cell = ({ n, rate }: { n: number; rate: number }) => (
  <td className={td}>{int(n)} <span className="inline-block w-[52px] text-mute">{rate}%</span></td>
);

type BreakdownRow = Omit<Summary['attribution'][number], 'utm_content'> & { name: string };

/** Sessions to purchases, one row per creative or intent. */
function Breakdown({ title, note, head, empty, rows }: { title: string; note: string; head: string; empty: string; rows: BreakdownRow[] }) {
  return (
    <Section title={title} note={note}>
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr><th className={th}>{head}</th><th className={th}>Sessions</th><th className={th}>Input focus</th><th className={th}>Scans</th><th className={th}>Unlock clicks</th><th className={th}>Checkouts</th><th className={th}>Purchases</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name}>
                  <th scope="row" className={rowHead} title={r.name}>{r.name}</th>
                  <td className={td}>{int(r.sessions)}</td>
                  <Cell n={r.focuses} rate={r.focus_rate} />
                  <Cell n={r.scans} rate={r.scan_rate} />
                  <Cell n={r.unlock_clicks} rate={r.unlock_rate} />
                  <Cell n={r.checkouts} rate={r.checkout_rate} />
                  <Cell n={r.purchases} rate={r.purchase_rate} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>{empty}</Empty>
      )}
    </Section>
  );
}

/** Checkout & in-app browser health: raw counts in the range, with how many scans they came from. */
function CheckoutHealth({ rows, unlockToForm }: { rows: Summary['checkout_health']; unlockToForm: Summary['unlock_to_form_ms'] }) {
  const ms = (v: number | null) => (v === null ? '—' : `${Math.round(v).toLocaleString('en-US')} ms`);
  const by = new Map(rows.map((r) => [r.key, r]));
  const share = (a?: string, b?: string) => {
    const x = a ? by.get(a)?.scans ?? 0 : 0;
    const y = b ? by.get(b)?.scans ?? 0 : 0;
    return y ? `${Math.round((x / y) * 1000) / 10}%` : '—';
  };
  return (
    <Section
      title="Checkout & In-App Browser Health"
      note={`Server events in this range (count, and distinct scans). Consent ticked per box seen: ${share('consent_tick', 'consent_view')} of scans. In-app browsers that tapped out to Safari/Chrome: ${share('inapp_open_browser_click', 'inapp_detected')} of scans. Median unlock tap → card form on screen: ${ms(unlockToForm.all)} (in-app ${ms(unlockToForm.inapp)}).`}
    >
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead><tr><th className={th}>Moment</th><th className={th}>Events</th><th className={th}>Scans</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <th scope="row" className={`${rowHead} ${r.label.startsWith('…') ? 'pl-4 text-mute' : ''}`}>{r.label}</th>
                <td className={td}>{int(r.events)}</td>
                <td className={td}>{int(r.scans)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

/** One A/B test: each arm's funnel from results view to purchase, with rates of results views, and the best rate per column marked. */
function Experiment({ name, arms }: { name: string; arms: Summary['experiments'][number]['variants'] }) {
  const best = (k: 'unlock_rate' | 'checkout_rate' | 'purchase_rate' | 'unlock_to_checkout') => {
    const max = Math.max(...arms.map((a) => a[k]));
    return (v: number) => (max > 0 && v === max && arms.filter((a) => a[k] === max).length === 1 ? 'text-ink' : '');
  };
  const cols = { unlock: best('unlock_rate'), checkout: best('checkout_rate'), purchase: best('purchase_rate'), u2c: best('unlock_to_checkout') };
  return (
    <Section title={`A/B test · ${name}`} note="Sessions by the arm their funnel events carry. Rates are shares of that arm’s results views; Unlock → checkout is checkouts per unlock click. Small samples swing a lot: wait for a few hundred results views per arm before calling it.">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead><tr><th className={th}>Arm</th><th className={th}>Results viewed</th><th className={th}>Unlock clicks</th><th className={th}>Checkouts</th><th className={th}>Purchases</th><th className={th}>Unlock → checkout</th></tr></thead>
          <tbody>
            {arms.map((a) => (
              <tr key={a.variant}>
                <th scope="row" className={`${rowHead} capitalize`}>{a.variant}</th>
                <td className={td}>{int(a.results)}</td>
                <td className={`${td} ${cols.unlock(a.unlock_rate)}`}>{int(a.unlocks)} <span className="inline-block w-[52px] text-mute">{a.unlock_rate}%</span></td>
                <td className={`${td} ${cols.checkout(a.checkout_rate)}`}>{int(a.checkouts)} <span className="inline-block w-[52px] text-mute">{a.checkout_rate}%</span></td>
                <td className={`${td} ${cols.purchase(a.purchase_rate)}`}>{int(a.purchases)} <span className="inline-block w-[52px] text-mute">{a.purchase_rate}%</span></td>
                <td className={`${td} ${cols.u2c(a.unlock_to_checkout)}`}>{pct(a.unlock_to_checkout)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

function Devices({ rows }: { rows: Summary['devices'] }) {
  return (
    <Section title="Devices">
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr><th className={th}>Device</th><th className={th}>Sessions</th><th className={th}>Scans</th><th className={th}>Unlocks</th><th className={th}>Checkouts</th><th className={th}>Paid</th><th className={th}>Conv.</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.device_type}>
                  <th scope="row" className={`${rowHead} capitalize`}>{r.device_type}</th>
                  <td className={td}>{int(r.sessions)}</td>
                  <td className={td}>{int(r.scans)}</td>
                  <td className={td}>{int(r.unlock_clicks)}</td>
                  <td className={td}>{int(r.checkouts)}</td>
                  <td className={td}>{int(r.purchases)}</td>
                  <td className={td}>{r.conversion_rate}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>No sessions in this range.</Empty>
      )}
    </Section>
  );
}

function Ranked({ title, empty, rows }: { title: string; empty: string; rows: { name: string; note?: string; clicks: number; sessions: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.clicks));
  return (
    <Section title={title}>
      {rows.length ? (
        <ul>
          {rows.map((r) => (
            <li key={`${r.name}-${r.note ?? ''}`} title={`${r.name}: ${int(r.clicks)} clicks in ${int(r.sessions)} sessions`} className="border-t border-line py-2.5">
              <div className="flex items-baseline justify-between gap-4">
                <span className="min-w-0 truncate text-[14px] text-ink first-letter:uppercase">{r.name}{r.note && <span className="text-mute"> · {r.note}</span>}</span>
                <span className="num shrink-0 text-[13px] text-silver">{int(r.clicks)} <span className="text-mute">/ {int(r.sessions)} sess.</span></span>
              </div>
              <span className="mt-2 block h-1 rounded-r-[4px] bg-silver/70" style={{ width: `${(r.clicks / max) * 100}%` }} aria-hidden />
            </li>
          ))}
        </ul>
      ) : (
        <Empty>{empty}</Empty>
      )}
    </Section>
  );
}

function Sessions({ rows, open, onOpen }: { rows: Summary['recent_sessions']; open: string | null; onOpen: (id: string | null) => void }) {
  return (
    <Section title="Recent sessions" note="The 30 most recently active. Open one to follow it step by step.">
      {rows.length ? (
        <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
          {rows.map((s) => {
            const on = open === s.session_id;
            const panel = `session-${s.session_id}`;
            return (
              <li key={s.session_id} className="border-t border-line first:border-0">
                <button
                  onClick={() => onOpen(on ? null : s.session_id)}
                  aria-expanded={on}
                  aria-controls={on ? panel : undefined}
                  className="grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 text-left transition-colors hover:bg-surface-2 sm:px-5 md:grid-cols-[130px_80px_1fr_150px_100px]"
                >
                  <span className="num text-[13px] text-silver">{when(s.first_seen)}</span>
                  <span className="text-[13px] capitalize text-mute max-md:text-right">{s.device_type}</span>
                  <span className="min-w-0 truncate text-[14px] text-ink">
                    {s.utm_content ?? 'Direct / organic'}{s.utm_source && <span className="text-mute"> · {s.utm_source}</span>}
                  </span>
                  <span className="num text-right text-[12px] text-mute max-md:order-5 max-md:text-left">{s.path_count} page{s.path_count === 1 ? '' : 's'} · {s.event_count} event{s.event_count === 1 ? '' : 's'}</span>
                  <span className="text-right text-[13px]">
                    {s.purchased ? <span className="text-positive-ink">✓ Purchased</span> : s.reached_checkout ? <span className="text-warn-ink">Checkout</span> : <span className="text-mute">Browsed</span>}
                  </span>
                </button>
                {on && <Timeline id={panel} events={s.events} total={s.event_count} />}
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty>No sessions in this range.</Empty>
      )}
    </Section>
  );
}

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
/** The moments that matter in a timeline, in full ink. */
const KEY_EVENTS = new Set(['scan_submitted', 'results_viewed', 'paywall_viewed', 'unlock_cta_clicked', 'checkout_started', 'checkout_completed']);

function Timeline({ id, events, total }: { id: string; events: SessionEvent[]; total: number }) {
  const start = events.length ? Date.parse(events[0].created_at) : 0;
  return (
    <div id={id} className="border-t border-line bg-bg/60 px-4 py-3 sm:px-5">
      <ol>
        {events.map((e, i) => {
          const s = Math.round((Date.parse(e.created_at) - start) / 1000);
          const meta = Object.entries(e.metadata_json).filter(([, v]) => v !== null && v !== '');
          return (
            <li key={i} className="grid grid-cols-[62px_1fr] gap-x-3 py-1.5 md:grid-cols-[62px_190px_1fr]">
              <span className="num text-[12px] leading-5 text-dim" title={new Date(e.created_at).toLocaleString('en-GB')}>+{duration(s)}</span>
              <span className={`text-[13px] leading-5 ${e.event_name === 'checkout_completed' ? 'text-positive-ink' : KEY_EVENTS.has(e.event_name) ? 'font-medium text-ink' : 'text-silver'}`}>{words(e.event_name)}</span>
              <span className="num min-w-0 text-[12px] leading-5 text-mute [overflow-wrap:anywhere] max-md:col-start-2">
                <span className="text-silver">{e.path}</span>
                {meta.map(([k, v]) => <span key={k}> · {k} {typeof v === 'object' ? JSON.stringify(v) : String(v)}</span>)}
              </span>
            </li>
          );
        })}
      </ol>
      {total > events.length && <p className="pt-2 text-[12px] text-mute">Showing the first {events.length} of {total} events.</p>}
    </div>
  );
}
