import 'server-only';
import { REPORT_TTL_HOURS } from './expiry';

// One tiny query interface over two drivers:
//  - DATABASE_URL set  → real Postgres via `pg`
//  - DATABASE_URL empty → PGlite (real Postgres compiled to WASM, stored in ./.pglite) so `npm run dev` needs zero setup.

type Row = Record<string, any>;
interface Driver {
  query<T extends Row = Row>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  exec(sql: string): Promise<unknown>;
  /** Frees the connection (tests: PGlite's Postgres keeps a 10 s timer that holds the process open otherwise). */
  close(): Promise<void>;
}

const SCHEMA = /* sql */ `
create table if not exists users (
  id text primary key,
  provider text not null,
  provider_sub text not null,
  email text,
  name text,
  marketing_opt_in boolean not null default false,
  stripe_customer_id text,
  referral_code text unique,
  created_at timestamptz not null default now(),
  unique (provider, provider_sub)
);

create table if not exists scans (
  id text primary key,
  visitor_id text not null,
  user_id text references users(id) on delete set null,
  name text not null,
  city text,
  extra text,
  hook text,
  ref text,
  ip text,
  click_fb text,
  click_tt text,
  vs int,
  concern text,
  provider text,
  status text not null default 'created',
  progress_done int not null default 0,
  progress_total int not null default 0,
  chosen_candidate_id text,
  score int,
  first_impression text,
  deep_read text,
  contact_email text,
  email_opt_in boolean not null default false,
  paywall_viewed_at timestamptz,
  downsell_shown_at timestamptz,
  upsell_shown_at timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  completed_at timestamptz
);
create index if not exists scans_created_idx on scans (created_at);
create index if not exists scans_visitor_idx on scans (visitor_id);

create table if not exists scan_sources (
  scan_id text not null references scans(id) on delete cascade,
  source_id text not null,
  name text not null,
  domain text not null,
  status text not null,
  hits int not null default 0,
  seq int not null,
  primary key (scan_id, source_id)
);

create table if not exists candidates (
  scan_id text not null references scans(id) on delete cascade,
  id text not null,
  name text not null,
  location text,
  headline text,
  photo_url text,
  sources jsonb not null default '[]',
  score int,
  first_impression text,
  primary key (scan_id, id)
);

create table if not exists findings (
  id text primary key,
  scan_id text not null references scans(id) on delete cascade,
  candidate_id text,
  category text not null,
  source_name text not null,
  source_domain text not null,
  title text not null,
  snippet text,
  url text,
  surprise real not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists findings_scan_idx on findings (scan_id);

create table if not exists purchases (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  scan_id text references scans(id) on delete set null,
  kind text not null default 'checkout',
  items jsonb not null,
  amount int not null,
  currency text not null,
  stripe_payment_intent_id text unique,
  stripe_subscription_id text,
  status text not null default 'pending',
  refunded_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists subscriptions (
  stripe_subscription_id text primary key,
  user_id text not null references users(id) on delete cascade,
  scan_id text references scans(id) on delete set null,
  sku text not null,
  status text not null,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists unlocks (
  scan_id text not null references scans(id) on delete cascade,
  kind text not null,
  reason text not null,
  created_at timestamptz not null default now(),
  primary key (scan_id, kind)
);

create table if not exists events (
  id bigserial primary key,
  visitor_id text,
  user_id text,
  scan_id text,
  name text not null,
  props jsonb,
  flags jsonb,
  created_at timestamptz not null default now()
);
create index if not exists events_name_idx on events (name, created_at);

-- first-party behaviour tracking (lib/analytics-client.ts → /api/analytics/event → /admin/analytics)
create table if not exists analytics_events (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  session_id text not null,
  visitor_id text not null,
  event_name text not null,
  path text not null,
  referrer text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  fbclid text,
  device_type text,
  viewport text,
  metadata_json jsonb not null default '{}'::jsonb
);
create index if not exists idx_analytics_events_created_at on analytics_events (created_at);
create index if not exists idx_analytics_events_session_id on analytics_events (session_id);
create index if not exists idx_analytics_events_event_name on analytics_events (event_name);
create index if not exists idx_analytics_events_utm_content on analytics_events (utm_content);

create table if not exists emails (
  id text primary key,
  scan_id text references scans(id) on delete cascade,
  kind text not null,
  send_after timestamptz not null,
  sent_at timestamptz,
  unique (scan_id, kind)
);

-- upgrades for databases created by an earlier version
alter table scans add column if not exists contact_email text;
alter table scans add column if not exists ip text;
alter table scans add column if not exists click_fb text;
alter table scans add column if not exists click_tt text;
alter table scans add column if not exists vs int;
alter table scans add column if not exists concern text;
alter table findings add column if not exists fixed_at timestamptz;
-- 'sure' | 'likely' | 'possible' (lib/search/types.ts); null = found before this was recorded
alter table findings add column if not exists confidence text;
-- 'breach' | 'password_breach' | 'coverage' (lib/search/types.ts); null = a page the search returned
alter table findings add column if not exists signal text;
-- the ad's ?intent= value (lib/intents.ts), so the results repeat what the ad promised
alter table scans add column if not exists intent text;
alter table scans add column if not exists refreshed_at timestamptz;
alter table scans add column if not exists fail_reason text;
alter table scans add column if not exists notify_ready boolean not null default false;
alter table scans add column if not exists email_opt_in boolean not null default false;
alter table scans add column if not exists discovered_images jsonb not null default '[]';
-- when the paid Deep Archive & Image Scan finished
alter table scans add column if not exists deep_scanned_at timestamptz;
-- when the report expires (lib/expiry.ts); scans from before this column get theirs from created_at
alter table scans add column if not exists expires_at timestamptz;
update scans set expires_at = created_at + interval '${REPORT_TTL_HOURS} hours' where expires_at is null;
-- the first look at the checkout is paywall_viewed_at (above); this counts the page views that got there
alter table scans add column if not exists paywall_views int not null default 0;
alter table scans add column if not exists downsell_shown_at timestamptz;
-- the last time they opened the checkout (an unlock tap, the card fields or a wallet), and the one email about leaving it
alter table scans add column if not exists checkout_opened_at timestamptz;
alter table scans add column if not exists abandoned_email_sent_at timestamptz;
alter table candidates add column if not exists score int;
alter table candidates add column if not exists first_impression text;
alter table purchases add column if not exists kind text not null default 'checkout';
-- settle lease (one settler at a time; a crashed settle is retried after 2 minutes)
alter table purchases add column if not exists settle_at timestamptz;
-- name on the payment, per purchase (users.name is only updated when it matched)
alter table purchases add column if not exists payer_name text;
-- the auto-renewal consent the buyer ticked, kept with the billing record
alter table purchases add column if not exists consent_text text;
alter table purchases add column if not exists consent_at timestamptz;
alter table purchases add column if not exists consent_ip text;
-- the withdrawal box (lib/consent.ts -> WITHDRAWAL_WAIVER): ticked or not, its exact words, and when; null = bought before it existed
alter table purchases add column if not exists withdrawal_waived boolean;
alter table purchases add column if not exists withdrawal_text text;
alter table purchases add column if not exists withdrawal_waived_at timestamptz;
-- declined first-payment attempts (card-testing guard)
alter table purchases add column if not exists failures int not null default 0;
alter table subscriptions add column if not exists paused_at timestamptz;
-- a pause from the cancel flow runs until here (lib/retention.ts); null = never paused, or the older 30-day pause
alter table subscriptions add column if not exists paused_until timestamptz;
-- when the cancel flow's half-price offer was taken
alter table subscriptions add column if not exists discounted_at timestamptz;
alter table subscriptions add column if not exists cancel_at timestamptz;
alter table subscriptions add column if not exists annual_notice_for timestamptz;

create table if not exists removal_requests (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  finding_id text not null,
  broker text not null,
  status text not null default 'queued',
  created_at timestamptz not null default now(),
  unique (user_id, finding_id)
);

-- The DIY Removal Pack's checklist (lib/removal-pack.ts): one row per ticked item. item_key is the item's stable hash, so a
-- re-generated pack keeps its ticks. Goes with the scan and the account.
create table if not exists removal_pack_progress (
  scan_id text not null references scans(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  item_key text not null,
  done boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (scan_id, user_id, item_key)
);

-- Cancelling is by request only: a customer asks (/account, /cancel, or "Delete my data" with a paid plan) and the owner cancels
-- by hand in Stripe. No foreign keys on purpose: a request must outlive the account and the scans it was matched to.
create table if not exists cancel_requests (
  id text primary key,
  created_at timestamptz not null default now(),
  email text not null,
  user_id text,
  stripe_subscription_id text,
  stripe_customer_id text,
  reason text,
  status text not null default 'open',
  ip text,
  done_at timestamptz
);
-- which form it came from (/account, /cancel, account_deleted) and the subscription status when it was matched
alter table cancel_requests add column if not exists source text;
alter table cancel_requests add column if not exists subscription_status text;
-- the customer's confirmation email went out for this request (at most one a day per address)
alter table cancel_requests add column if not exists customer_emailed boolean not null default false;
create index if not exists cancel_requests_status_idx on cancel_requests (status, created_at);
create index if not exists cancel_requests_email_idx on cancel_requests (lower(email), created_at);

-- Free leak alerts (lib/leak-alerts.ts): single opt-in from the results page, one row per address. Checked weekly against
-- XposedOrNot; known_breaches is the last seen list of breach ids (null = no baseline yet). No foreign key on scan_id: scans are
-- deleted after 30 days, the opt-in lasts until they unsubscribe. Unsubscribed rows are kept (so we never email again) and
-- deleted 30 days later by /api/cron/cleanup.
create table if not exists leak_alert_optins (
  id text primary key,
  email text not null,
  scan_id text,
  source text not null default 'results',
  consent_at timestamptz not null default now(),
  ip text,
  is_test boolean not null default false,
  known_breaches jsonb,
  last_checked_at timestamptz,
  last_alert_at timestamptz,
  alerts_sent int not null default 0,
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists leak_alert_optins_email_idx on leak_alert_optins (lower(email));
create index if not exists leak_alert_optins_due_idx on leak_alert_optins (last_checked_at);

-- Shareable privacy score (lib/score-shares.ts → /score/<token>): a random token, never derived from the scan id, and a snapshot
-- of numbers only, taken from lib/outcome.ts → tally when the owner first taps "Share my score". One per scan. The public page
-- reads nothing else, so it shows no name, email, source or date. No foreign key: the numbers may outlive the scan.
create table if not exists score_shares (
  token text primary key,
  scan_id text not null,
  score int not null,
  found int not null default 0,
  breaches int not null default 0,
  images int not null default 0,
  brokers int not null default 0,
  accounts int not null default 0,
  threads int not null default 0,
  created_at timestamptz not null default now()
);
create unique index if not exists score_shares_scan_idx on score_shares (scan_id);
-- people-search sites nothing was matched on (they weigh 1 each in the score); null on snapshots taken before it was stored
alter table score_shares add column if not exists directories int;
`;

async function makeDriver(): Promise<Driver> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import('pg');
    const pool = new Pool({ connectionString: url, max: 5 });
    return {
      query: (sql, params) => pool.query(sql, params as any[]) as any,
      exec: (sql) => pool.query(sql),
      close: () => pool.end(),
    };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const pg = new PGlite(process.env.PGLITE_DIR || './.pglite');
  await pg.waitReady;
  return {
    query: (sql, params) => pg.query(sql, params as any[]) as any,
    exec: (sql) => pg.exec(sql),
    close: () => pg.close(),
  };
}

const g = globalThis as unknown as { __db?: Promise<Driver> };

function getDb(): Promise<Driver> {
  if (!g.__db) {
    g.__db = (async () => {
      const d = await makeDriver();
      await d.exec(SCHEMA);
      return d;
    })().catch((e) => {
      g.__db = undefined;
      throw e;
    });
  }
  return g.__db;
}

export async function q<T extends Row = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  const db = await getDb();
  const r = await db.query<T>(sql, params);
  return r.rows;
}

export async function q1<T extends Row = Row>(sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q<T>(sql, params);
  return rows[0] ?? null;
}
