import 'server-only';
import { q, q1 } from './db';
import { id } from './ids';
import { getUser, getVisitorId } from './session';
import { track } from './track';
import { HOOKS, HOOK_CONCERN } from './config';
import { REPORT_TTL_HOURS } from './expiry';
import { intentToConcern, resolveIntentParam } from './intents';
import { startScan } from './scanjob';
import type { ScanRow } from './scans';
import { isEmail, normalizeEmail } from './target';

export type ScanInput = Partial<Record<'email' | 'name' | 'city' | 'hook' | 'ref' | 'intent' | 'intentParam' | 'fbclid' | 'ttclid' | 'vs', unknown>>;
export type CreateResult = { id: string } | { error: string; status: 400 | 429 };

/** Friend's score from a "beat my score" link, or null. (Number(null) is 0 — check for absence first.) */
function vsScore(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 100 ? n : null;
}

/**
 * Creates a scan for the current visitor and starts it. Used by POST /api/scans and by the homepage's /?email=… link.
 * `native`: a plain form submit or page load, without our JavaScript. Those get repeated (a second tap, a reload), so the
 * same address within two minutes leads back to the scan that is already running instead of paying for another one.
 */
export async function createScan(body: ScanInput, ip: string, native = false): Promise<CreateResult> {
  // Email first. The address goes into scans.name too, so everything that reads the searched target keeps working.
  // { name, city } is the older form of this call and still works.
  const email = body.email != null && body.email !== '' ? normalizeEmail(body.email) : null;
  if (email !== null && !isEmail(email)) return { error: 'Check your email address.', status: 400 };
  const name = email ?? String(body.name ?? '').replace(/[\s@]+/g, ' ').trim().slice(0, 80);
  if (!email && name.split(' ').filter((p) => p.length > 1).length < 2) return { error: 'Enter your email address.', status: 400 };
  // Optional: puts the right person first on "Which one is you?".
  const city = !email && typeof body.city === 'string' ? body.city.replace(/\s+/g, ' ').trim().slice(0, 60) || null : null;
  const hook = typeof body.hook === 'string' && Object.keys(HOOKS).includes(body.hook) ? body.hook : null;
  const ref = typeof body.ref === 'string' && body.ref ? body.ref.slice(0, 16).toUpperCase() : null;
  const clip = (v: unknown) => (typeof v === 'string' && v ? v.slice(0, 500) : null);
  const str = (v: unknown) => (typeof v === 'string' ? v : null);
  const [visitorId, user] = await Promise.all([getVisitorId(), getUser()]);

  if (native) {
    const same = await q1<{ id: string }>(
      `select id from scans where visitor_id = $1 and name = $2 and status <> 'failed' and created_at > now() - interval '2 minutes' order by created_at desc limit 1`,
      [visitorId, name],
    );
    if (same) return same;
  }

  // Every scan spends real search credits — stop bots and scripted abuse.
  const recent = await q1<{ byv: string; byip: string }>(
    `select count(*) filter (where visitor_id = $1)::text as byv, count(*) filter (where ip = $2)::text as byip
       from scans where created_at > now() - interval '1 hour'`,
    [visitorId, ip],
  );
  if (Number(recent?.byv ?? 0) >= 5 || (ip && Number(recent?.byip ?? 0) >= 12)) {
    return { error: 'Too many scans in a short time. Try again in an hour.', status: 429 };
  }

  const scanId = id('s', 14);
  await q('insert into scans (id, visitor_id, user_id, name, hook, ref, ip, click_fb, click_tt, vs, concern, city, contact_email, intent, expires_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14, now() + make_interval(hours => $15))', [
    scanId,
    visitorId,
    user?.id ?? null,
    name,
    hook,
    ref,
    ip,
    clip(body.fbclid),
    clip(body.ttclid),
    vsScore(body.vs),
    (hook ? HOOK_CONCERN[hook] : null) ?? intentToConcern(str(body.intent), str(body.intentParam)),
    city,
    email,
    // The ad they clicked, or else the default intent
    (resolveIntentParam(str(body.intentParam)) ?? resolveIntentParam(str(body.intent)))?.param ?? null,
    REPORT_TTL_HOURS, // counted from the database's now(), the same instant as created_at
  ]);
  // Start scanning right away — the scan screen connects to an already-running job.
  const row = await q1<ScanRow>('select * from scans where id = $1', [scanId]);
  if (row) startScan(row);
  await track('scan_start', { visitorId, userId: user?.id, scanId }, { hook, ref, by: email ? 'email' : 'name', ...(native ? { native: true } : {}) });
  return { id: scanId };
}
