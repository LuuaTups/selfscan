import 'server-only';
import { notFound } from 'next/navigation';
import { q, q1 } from './db';
import { getUser, getVisitorId, type User } from './session';
import { namesMatch } from './namematch';
import { THRESHOLDS, isBasic, isPlus, type Plan, type Sku } from './config';
import type { Candidate, Category, Confidence, Finding, Signal } from './search/types';
import { confirmed, exposureScore } from './scoring';
import { firstImpression } from './ai';
import { realPhotos } from './photos';

export type ScanRow = {
  id: string;
  visitor_id: string;
  user_id: string | null;
  name: string;
  city: string | null;
  extra: string | null;
  hook: string | null;
  ref: string | null;
  provider: string | null;
  status: 'created' | 'scanning' | 'done' | 'failed';
  progress_done: number;
  progress_total: number;
  chosen_candidate_id: string | null;
  score: number | null;
  first_impression: string | null;
  deep_read: string | null;
  vs: number | null;
  concern: string | null;
  /** The ad's ?intent= value (lib/intents.ts). Null on older scans. */
  intent?: string | null;
  fail_reason: string | null;
  notify_ready: boolean;
  contact_email: string | null;
  email_opt_in: boolean;
  /** First look at the checkout, and how many page views got there. */
  paywall_viewed_at: string | null;
  paywall_views: number;
  checkout_opened_at: string | null;
  abandoned_email_sent_at: string | null;
  downsell_shown_at: string | null;
  upsell_shown_at: string | null;
  /** Image URLs the search returned (read through parseImages: scans from before this column have none). */
  discovered_images?: string[] | null;
  deep_scanned_at?: string | null;
  created_at: string;
  /** created_at + REPORT_TTL_HOURS (lib/expiry.ts). */
  expires_at: string | null;
};

type FindingRow = {
  id: string;
  candidate_id: string | null;
  category: Category;
  source_name: string;
  source_domain: string;
  title: string;
  snippet: string | null;
  url: string | null;
  surprise: number;
  confidence: Confidence | null;
  signal: Signal | null;
};

export const toFinding = (r: FindingRow): Finding => ({
  id: r.id,
  candidateId: r.candidate_id,
  category: r.category,
  sourceName: r.source_name,
  sourceDomain: r.source_domain,
  title: r.title,
  snippet: r.snippet ?? undefined,
  url: r.url ?? undefined,
  surprise: Number(r.surprise),
  confidence: r.confidence ?? undefined,
  signal: r.signal ?? undefined,
});

/** discovered_images as a clean list, whatever the driver or an older row gives: always an array of unique, real photos (lib/photos.ts). */
export function parseImages(value: unknown): string[] {
  let v = value;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return [];
    }
  }
  return realPhotos(v);
}

/** Loads a scan the current visitor/user is allowed to see, or 404s. */
export async function loadScan(id: string): Promise<{ scan: ScanRow; user: User | null; visitorId: string }> {
  const [scan, user, visitorId] = await Promise.all([
    q1<ScanRow>('select * from scans where id = $1', [id]),
    getUser(),
    getVisitorId(),
  ]);
  if (!scan) notFound();
  const owner = scan.visitor_id === visitorId || (user && scan.user_id === user.id);
  if (!owner) notFound();
  return { scan: { ...scan, discovered_images: parseImages(scan.discovered_images) }, user, visitorId };
}

/** Same check for API routes: returns null instead of throwing a 404 page. */
export async function loadScanApi(id: string) {
  const [scan, user, visitorId] = await Promise.all([
    q1<ScanRow>('select * from scans where id = $1', [id]),
    getUser(),
    getVisitorId(),
  ]);
  if (!scan) return null;
  const owner = scan.visitor_id === visitorId || (user && scan.user_id === user.id);
  return owner ? { scan: { ...scan, discovered_images: parseImages(scan.discovered_images) }, user, visitorId } : null;
}

export async function getCandidates(scanId: string): Promise<Candidate[]> {
  const rows = await q<{ id: string; name: string; location: string | null; headline: string | null; photo_url: string | null; sources: string[] }>(
    'select id, name, location, headline, photo_url, sources from candidates where scan_id = $1 order by id',
    [scanId],
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    location: r.location ?? undefined,
    headline: r.headline ?? undefined,
    photoUrl: r.photo_url ?? undefined,
    sources: Array.isArray(r.sources) ? r.sources : JSON.parse(String(r.sources || '[]')),
  }));
}

/** Findings for the scan's candidate, picked automatically or by hand (plus unattributed ones). */
export async function getFindings(scan: Pick<ScanRow, 'id' | 'chosen_candidate_id'>): Promise<Finding[]> {
  const rows = await q<FindingRow>(
    `select id, candidate_id, category, source_name, source_domain, title, snippet, url, surprise, confidence, signal
       from findings
      where scan_id = $1 and (candidate_id is null or candidate_id = $2)
      order by coalesce(signal, '') = 'coverage', coalesce(confidence, '') = 'possible', surprise desc, id`,
    [scan.id, scan.chosen_candidate_id ?? '__none__'], // 'none' = "none of these is me" → only unattributed results
  );
  return rows.map(toFinding);
}

/** A real listing on a people-search site replaces the "you could be on it" entry for that site. */
export const dropCoveredDirectories = (scanId: string) =>
  q(
    `delete from findings c where c.scan_id = $1 and c.signal = 'coverage'
       and exists (select 1 from findings f where f.scan_id = c.scan_id and f.source_domain = c.source_domain and f.signal is distinct from 'coverage')`,
    [scanId],
  );

/** Called when the user picks "this is me": instant, because score + first impression were precomputed during the scan. */
export async function chooseCandidate(scan: ScanRow, candidateId: string) {
  const c = await q1<{ score: number | null; first_impression: string | null }>(
    'select score, first_impression from candidates where scan_id = $1 and id = $2',
    [scan.id, candidateId],
  );
  if (!c && candidateId !== 'none') throw new Error('Unknown candidate');
  let { score, first_impression } = c ?? { score: null, first_impression: null };
  if (score == null || first_impression == null) {
    const r = await scoreCandidate(scan, candidateId);
    score = r.score;
    first_impression = r.impression;
  }
  await q('update scans set chosen_candidate_id = $2, score = $3, first_impression = $4 where id = $1', [scan.id, candidateId, score, first_impression]);
}

/**
 * Nobody is asked "which one is you?" before the results: the strongest profile is chosen for them. A profile in the city
 * they typed comes first, then the one with the most exposure (each score includes the results that fit every profile).
 * The other people's findings are never mixed in. /pick stays as an optional way to switch.
 */
export async function autoChooseCandidate(scan: ScanRow): Promise<ScanRow> {
  if (scan.chosen_candidate_id) return scan;
  const candidates = await getCandidates(scan.id);
  if (!candidates.length) return scan;
  const city = scan.city?.split(',')[0].trim().toLowerCase();
  const scored = await Promise.all(
    // No AI sentence here: it could describe someone else.
    candidates.map(async (c) => ({ id: c.id, near: !!city && !!c.location?.toLowerCase().includes(city), sources: c.sources.length, score: (await scoreCandidate(scan, c.id, false)).score })),
  );
  scored.sort((a, b) => Number(b.near) - Number(a.near) || b.score - a.score || b.sources - a.sources);
  const { id, score } = scored[0];
  await q('update scans set chosen_candidate_id = $2, score = $3 where id = $1 and chosen_candidate_id is null', [scan.id, id, score]);
  // Read back: a second request (or a tap on /pick) may have been first.
  const now = await q1<{ chosen_candidate_id: string | null; score: number | null }>('select chosen_candidate_id, score from scans where id = $1', [scan.id]);
  return { ...scan, chosen_candidate_id: now?.chosen_candidate_id ?? id, score: now?.score ?? score };
}

/**
 * Score (+ the AI "first impression" only when withImpression) for one candidate. When a scan ends, every
 * candidate gets just the score (cheap, no AI about people who aren't the user); the impression is written
 * when there is only one candidate, or once the person says which one they are on /pick.
 */
export async function scoreCandidate(scan: Pick<ScanRow, 'id' | 'name'>, candidateId: string, withImpression = true) {
  const findings = await getFindings({ id: scan.id, chosen_candidate_id: candidateId });
  const score = exposureScore(findings);
  const own = confirmed(findings); // a sentence about them must not describe a namesake
  const impression = withImpression && own.length ? await firstImpression(scan.name, own, score) : null;
  if (candidateId !== 'none') await q('update candidates set score = $3, first_impression = $4 where scan_id = $1 and id = $2', [scan.id, candidateId, score, impression]);
  return { score, impression };
}

export type Entitlement = {
  /** This report belongs to the account: it was paid for, or the account's name covers it (always true for an email scan). */
  covered: boolean;
  level: 'score' | 'full';
  plan: Plan | null;
  deepRead: boolean;
  alertsUntil: Date | null;
  /** The plan is paused until then: no re-scans, alerts or charges. The report itself stays open, it has been paid for. Null when not paused. */
  pausedUntil: Date | null;
  /** Bought once for this report, or an older removal subscription. */
  removal: boolean;
  /** The DIY Removal Pack, bought for this report: a paid purchase with 'removal_pack' that was not refunded. */
  removalPack: boolean;
  /** Refunded by the old payer-name check (removed; no new purchase gets this). */
  mismatchRefund: boolean;
  /** Refunded (old automatic refunds, or by hand) — the report stays unlocked. */
  refunded: boolean;
};

export async function getEntitlement(scan: ScanRow, user: User | null): Promise<Entitlement> {
  const base: Entitlement = { covered: false, level: 'score', plan: null, deepRead: false, alertsUntil: null, pausedUntil: null, removal: false, removalPack: false, mismatchRefund: false, refunded: false };
  if (!user) return base;

  const [purchases, subs] = await Promise.all([
    q<{ items: Sku[] | string; status: string; refunded_at: string | null; kind: string }>(
      `select items, status, refunded_at, kind from purchases where user_id = $1 and scan_id = $2 and status in ('paid','refunded_mismatch')`,
      [user.id, scan.id],
    ),
    q<{ sku: Sku; status: string; current_period_end: string | null; paused_until: string | null }>(
      `select sku, status, current_period_end, paused_until from subscriptions where user_id = $1 and status in ('active','trialing','past_due')`,
      [user.id],
    ),
  ]);

  // A paid checkout for THIS scan always unlocks it, whatever name is on the card. Otherwise the account's own name covers
  // new scans of the same person.
  const covered = purchases.some((p) => p.kind === 'checkout' && p.status === 'paid') || namesMatch(scan.name, user.name);

  const paidItems = new Set<Sku>();
  const itemsOf = (p: { items: Sku[] | string }): Sku[] => (typeof p.items === 'string' ? JSON.parse(p.items) : p.items);
  const removalPack = purchases.some((p) => p.status === 'paid' && !p.refunded_at && itemsOf(p).includes('removal_pack'));
  for (const p of purchases) {
    if (p.status === 'refunded_mismatch') base.mismatchRefund = true;
    else {
      itemsOf(p).forEach((i: Sku) => paidItems.add(i));
      if (p.refunded_at) base.refunded = true;
    }
  }
  // Over by itself once the date has passed. A plan that is running goes before a paused one; a paused plan still counts as a
  // plan, so nobody is sold the same report twice.
  const paused = (s: { paused_until: string | null }) => !!s.paused_until && new Date(s.paused_until) > new Date();
  subs.sort((a, b) => Number(paused(a)) - Number(paused(b)));
  const plus = subs.find((s) => isPlus(s.sku));
  const basic = subs.find((s) => isBasic(s.sku));
  const plan: Plan | null = plus ? (plus.sku as Plan) : basic ? (basic.sku as Plan) : null;
  const plans = [plus, basic].filter((s) => !!s);
  const pausedUntil = plans.length && plans.every(paused) ? new Date((plus ?? basic)!.paused_until!) : null;
  // A refunded purchase keeps the report open even though the subscription was cancelled.
  const full = covered && (!!plan || base.refunded);

  return {
    ...base,
    covered,
    level: full ? 'full' : 'score',
    plan: covered ? plan : null,
    deepRead: full && paidItems.has('deep_read'),
    alertsUntil: full && plus?.current_period_end && !paused(plus) ? new Date(plus.current_period_end) : null,
    pausedUntil: full ? pausedUntil : null,
    removal: paidItems.has('removal') || subs.some((s) => s.sku === 'removal'),
    removalPack,
  };
}

/** Real count of scans started today; null when below the display threshold. */
export async function scansTodayDisplay(): Promise<number | null> {
  try {
    const r = await q1<{ n: string }>(`select count(*)::text as n from scans where created_at >= date_trunc('day', now())`);
    const n = Number(r?.n ?? 0);
    return n >= THRESHOLDS.scansTodayMin ? n : null;
  } catch {
    return null;
  }
}

/** Real number of paid report unlocks in the last 7 days; null below the display threshold. */
export async function unlocksThisWeek(): Promise<number | null> {
  try {
    const r = await q1<{ n: string }>(
      `select count(*)::text as n from purchases where kind = 'checkout' and status = 'paid' and refunded_at is null and created_at > now() - interval '7 days'`,
    );
    const n = Number(r?.n ?? 0);
    return n >= THRESHOLDS.unlocksWeekMin ? n : null;
  } catch {
    return null;
  }
}

/** "More visible than X% of people", from the real score distribution. null when the sample is too small. */
export async function scorePercentile(score: number): Promise<number | null> {
  const r = await q1<{ total: string; below: string }>(
    `select count(*)::text as total, count(*) filter (where score < $1)::text as below from scans where score is not null`,
    [score],
  );
  const total = Number(r?.total ?? 0);
  if (total < THRESHOLDS.percentileSampleMin) return null;
  return Math.round((Number(r?.below ?? 0) / total) * 100);
}
