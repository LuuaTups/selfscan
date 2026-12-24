import 'server-only';
import { q, q1 } from './db';
import { INTENTS } from './intents';

const RANGES = { '24h': '24 hours', '7d': '7 days', '30d': '30 days', all: null } as const;
export type Range = keyof typeof RANGES;
export const isRange = (v: string): v is Range => Object.keys(RANGES).includes(v);

export type FunnelStep = {
  key: string;
  label: string;
  sessions: number;
  /** % of the step before that got here; null on the first step. Over 100 when people join mid-funnel (an email link). */
  step_rate: number | null;
  drop_off: number | null;
  /** % of all sessions */
  overall_rate: number;
};
type Counts = { sessions: number; scans: number; unlock_clicks: number; checkouts: number; purchases: number };
export type ExperimentArm = {
  variant: string;
  results: number;
  unlocks: number;
  checkouts: number;
  purchases: number;
  unlock_rate: number;
  checkout_rate: number;
  purchase_rate: number;
  /** checkouts started per unlock click session */
  unlock_to_checkout: number;
};
/** The running tests and their arms (lib/flags.ts). Constants only: they are interpolated into SQL. */
const EXPERIMENTS: { name: string; variants: string[] }[] = [{ name: 'conv_copy_v1', variants: ['control', 'curiosity'] }];
export type SessionEvent = { created_at: string; event_name: string; path: string; metadata_json: Record<string, unknown> };
export type Summary = {
  range: Range;
  overview: { sessions: number; visitors: number; events: number; avg_scroll_pct: number | null; avg_time_sec: number | null; conversion_rate: number };
  funnel: FunnelStep[];
  attribution: (Counts & { utm_content: string; scan_rate: number; unlock_rate: number; checkout_rate: number; purchase_rate: number })[];
  /** By hero pill. Sessions that neither tapped a pill nor scanned have no intent and are left out. */
  intents: (Counts & { intent: string; label: string; scan_rate: number; unlock_rate: number; checkout_rate: number; purchase_rate: number })[];
  devices: (Counts & { device_type: string; conversion_rate: number })[];
  /** A/B tests, one row per arm. Sessions are counted by the arm their funnel events carry (metadata ab_variant). Rates are of results views. */
  experiments: { name: string; variants: ExperimentArm[] }[];
  top_triggers: { teasers: { source: string; category: string; clicks: number; sessions: number }[]; surfaces: { surface: string; clicks: number; sessions: number }[] };
  recent_sessions: {
    session_id: string;
    first_seen: string;
    device_type: string;
    utm_content: string | null;
    utm_source: string | null;
    path_count: number;
    event_count: number;
    reached_checkout: boolean;
    purchased: boolean;
    events: SessionEvent[];
  }[];
};

const STEPS = [
  ['page_view', 'Sessions'],
  ['input_focus', 'Input focus'],
  ['scan_submitted', 'Scan submitted'],
  ['results_viewed', 'Results viewed'],
  ['unlock_cta_clicked', 'Unlock clicked'],
  ['checkout_started', 'Checkout started'],
  ['checkout_completed', 'Purchase completed'],
] as const;

const rate = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);

const rates = (r: Counts) => ({
  scan_rate: rate(r.scans, r.sessions),
  unlock_rate: rate(r.unlock_clicks, r.sessions),
  checkout_rate: rate(r.checkouts, r.sessions),
  purchase_rate: rate(r.purchases, r.sessions),
});

/** A number from the metadata, kept between 0 and `max`. Events are public input, so a non-number must not break the query. */
const num = (key: string, max: number) =>
  `case when jsonb_typeof(metadata_json->'${key}') = 'number' then least(greatest((metadata_json->>'${key}')::numeric, 0), ${max}) end`;

export async function analyticsSummary(range: Range): Promise<Summary> {
  const span = RANGES[range];
  // Everything interpolated below is a constant from this file.
  const where = `path !~ '^/admin(/|$)'${span ? ` and created_at > now() - interval '${span}'` : ''}`;

  // One row per session, so a session counts once however many events it sent.
  const perSession = `
    with s as (
      select session_id,
        coalesce((array_agg(utm_content order by id) filter (where utm_content <> ''))[1], '(direct / organic)') as utm_content,
        coalesce((array_agg(device_type order by id) filter (where device_type <> ''))[1], 'unknown') as device_type,
        -- the one they scanned with, else the last one tapped; unknown values are ignored
        (array_agg(metadata_json->>'intent' order by (event_name = 'scan_submitted') desc, id desc)
          filter (where event_name in ('intent_selected', 'scan_submitted') and metadata_json->>'intent' in (${INTENTS.map((i) => `'${i.id}'`).join(', ')})))[1] as intent,
        bool_or(event_name = 'scan_submitted') as scan,
        bool_or(event_name = 'unlock_cta_clicked') as unlock,
        bool_or(event_name = 'checkout_started') as checkout,
        bool_or(event_name = 'checkout_completed') as purchase
      from analytics_events where ${where} group by session_id
    )`;
  const counts = `count(*)::int as sessions,
    count(*) filter (where scan)::int as scans,
    count(*) filter (where unlock)::int as unlock_clicks,
    count(*) filter (where checkout)::int as checkouts,
    count(*) filter (where purchase)::int as purchases`;

  // One arm per session: the first one its events carried.
  const arms = (e: (typeof EXPERIMENTS)[number]) => `
    with s as (
      select session_id,
        (array_agg(metadata_json->>'ab_variant' order by id) filter (where metadata_json->>'ab_variant' in (${e.variants.map((v) => `'${v}'`).join(', ')})))[1] as variant,
        bool_or(event_name = 'results_viewed') as results,
        bool_or(event_name = 'unlock_cta_clicked') as unlock,
        bool_or(event_name = 'checkout_started') as checkout,
        bool_or(event_name = 'checkout_completed') as purchase
      from analytics_events where ${where} and session_id in (select session_id from analytics_events where ${where} and metadata_json ? 'ab_variant')
      group by session_id
    )
    select variant, count(*) filter (where results)::int as results, count(*) filter (where unlock)::int as unlocks,
      count(*) filter (where checkout)::int as checkouts, count(*) filter (where purchase)::int as purchases
    from s where variant is not null group by 1 order by 1`;

  const [overview, steps, attribution, intents, devices, teasers, surfaces, recent, experimentData] = await Promise.all([
    q1<{ sessions: number; visitors: number; events: number; scroll: number | null; time: number | null }>(`
      select count(distinct session_id)::int as sessions, count(distinct visitor_id)::int as visitors, count(*)::int as events,
        round(avg(${num('max_scroll_pct', 100)}) filter (where event_name = 'page_exit'), 1)::float8 as scroll,
        round(avg(${num('time_on_page_sec', 3600)}) filter (where event_name = 'page_exit'), 1)::float8 as time
      from analytics_events where ${where}`),
    q<{ event_name: string; n: number }>(
      `select event_name, count(distinct session_id)::int as n from analytics_events where ${where} and event_name = any($1::text[]) group by 1`,
      [STEPS.map(([key]) => key)],
    ),
    q<Counts & { utm_content: string }>(`${perSession} select utm_content, ${counts} from s group by 1 order by sessions desc, 1 limit 50`),
    q<Counts & { intent: string }>(`${perSession} select intent, ${counts} from s where intent is not null group by 1 order by sessions desc, 1`),
    q<Counts & { device_type: string }>(`${perSession} select device_type, ${counts} from s group by 1 order by sessions desc, 1 limit 10`),
    q<{ source: string; category: string; clicks: number; sessions: number }>(`
      select coalesce(metadata_json->>'source', 'unknown') as source, coalesce(metadata_json->>'category', 'unknown') as category,
        count(*)::int as clicks, count(distinct session_id)::int as sessions
      from analytics_events where ${where} and event_name = 'blurred_item_clicked' group by 1, 2 order by clicks desc, 1 limit 12`),
    q<{ surface: string; clicks: number; sessions: number }>(`
      select coalesce(metadata_json->>'surface', 'unknown') as surface, count(*)::int as clicks, count(distinct session_id)::int as sessions
      from analytics_events where ${where} and event_name = 'unlock_cta_clicked' group by 1 order by clicks desc, 1 limit 12`),
    q<Omit<Summary['recent_sessions'][number], 'events' | 'first_seen'> & { first_seen: Date }>(`
      select session_id, min(created_at) as first_seen,
        coalesce((array_agg(device_type order by id) filter (where device_type <> ''))[1], 'unknown') as device_type,
        (array_agg(utm_content order by id) filter (where utm_content <> ''))[1] as utm_content,
        (array_agg(utm_source order by id) filter (where utm_source <> ''))[1] as utm_source,
        count(distinct path)::int as path_count, count(*)::int as event_count,
        bool_or(event_name = 'checkout_started') as reached_checkout,
        bool_or(event_name = 'checkout_completed') as purchased
      from analytics_events where ${where} group by session_id order by max(id) desc limit 30`),
    Promise.all(EXPERIMENTS.map((e) => q<Omit<ExperimentArm, 'unlock_rate' | 'checkout_rate' | 'purchase_rate' | 'unlock_to_checkout'>>(arms(e)))),
  ]);

  // Timelines: the first 200 events of each of those sessions.
  const timeline = recent.length
    ? await q<{ session_id: string; created_at: Date; event_name: string; path: string; metadata_json: Record<string, unknown> }>(
        `select session_id, created_at, event_name, path, metadata_json from (
           select *, row_number() over (partition by session_id order by id) as rn
           from analytics_events where ${where} and session_id = any($1::text[])
         ) e where rn <= 200 order by id`,
        [recent.map((r) => r.session_id)],
      )
    : [];
  const events = new Map<string, SessionEvent[]>();
  for (const { session_id, created_at, ...e } of timeline) {
    const list = events.get(session_id) ?? [];
    list.push({ ...e, created_at: new Date(created_at).toISOString() });
    events.set(session_id, list);
  }

  const byName = new Map(steps.map((s) => [s.event_name, s.n]));
  const n = STEPS.map(([key]) => byName.get(key) ?? 0);
  const sessions = overview?.sessions ?? 0;

  return {
    range,
    overview: {
      sessions,
      visitors: overview?.visitors ?? 0,
      events: overview?.events ?? 0,
      avg_scroll_pct: overview?.scroll ?? null,
      avg_time_sec: overview?.time ?? null,
      conversion_rate: rate(n[n.length - 1], sessions),
    },
    funnel: STEPS.map(([key, label], i) => {
      const step = i && n[i - 1] ? rate(n[i], n[i - 1]) : null;
      return { key, label, sessions: n[i], step_rate: step, drop_off: step === null ? null : Math.max(0, Math.round((100 - step) * 10) / 10), overall_rate: rate(n[i], n[0]) };
    }),
    attribution: attribution.map((r) => ({ ...r, ...rates(r) })),
    intents: intents.map((r) => ({ ...r, label: INTENTS.find((i) => i.id === r.intent)?.label ?? r.intent, ...rates(r) })),
    devices: devices.map((r) => ({ ...r, conversion_rate: rate(r.purchases, r.sessions) })),
    experiments: EXPERIMENTS.map((e, i) => ({
      name: e.name,
      // Every arm gets a row, also before its first session.
      variants: e.variants.map((v) => {
        const r = experimentData[i].find((x) => x.variant === v) ?? { variant: v, results: 0, unlocks: 0, checkouts: 0, purchases: 0 };
        return { ...r, unlock_rate: rate(r.unlocks, r.results), checkout_rate: rate(r.checkouts, r.results), purchase_rate: rate(r.purchases, r.results), unlock_to_checkout: rate(r.checkouts, r.unlocks) };
      }),
    })),
    top_triggers: { teasers, surfaces },
    recent_sessions: recent.map((r) => ({ ...r, first_seen: new Date(r.first_seen).toISOString(), events: events.get(r.session_id) ?? [] })),
  };
}
