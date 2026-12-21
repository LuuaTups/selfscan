import { NextResponse } from 'next/server';
import { q } from '@/lib/db';
import { allow, clientIp, HOUR } from '@/lib/ratelimit';

// First-party behaviour events from lib/analytics-client.ts. Public and unauthenticated, so nothing in a body is trusted:
// every field is cut to size, and anything that looks like an email address is removed.

const MAX_EVENTS = 50;
const MAX_BODY = 128_000;
const MAX_METADATA = 4_000;
/** Crawlers that say so. curl and other plain clients are let through, for testing. */
const BOT = /bot\b|crawl|spider|slurp|facebookexternalhit|meta-externalagent|bingpreview|lighthouse/i;
const EMAIL = /[^\s@"\\]{1,64}@[^\s@"\\]{1,190}\.[a-z]{2,}/gi;

const COLUMNS = ['session_id', 'visitor_id', 'event_name', 'path', 'referrer', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'fbclid', 'device_type', 'viewport', 'metadata_json'];

/** Trimmed and shortened text, or null. Postgres can't store NUL characters. */
function text(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  return v.replace(/\u0000/g, '').trim().slice(0, max).toWellFormed() || null;
}

function metadata(v: unknown): string {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return '{}';
  const json = JSON.stringify(v, (_, x) => (typeof x === 'string' ? x.replace(/\u0000/g, '').toWellFormed() : x));
  if (json.length > MAX_METADATA) return '{"truncated":true}';
  return json.replace(EMAIL, '[email]');
}

/** The insert parameters for one event, or null when a required field is missing. */
function row(e: any): (string | null)[] | null {
  if (!e || typeof e !== 'object') return null;
  const name = text(e.event_name, 64);
  const session = text(e.session_id, 64);
  const visitor = text(e.visitor_id, 64);
  // No query string: it can hold keys and signed tokens.
  const path = text(e.path, 300)?.split(/[?#]/)[0];
  if (!name || !/^[a-z0-9_]+$/i.test(name) || !session || !visitor || !path?.startsWith('/')) return null;
  return [
    session, visitor, name, path,
    text(e.referrer, 300), text(e.utm_source, 120), text(e.utm_medium, 120), text(e.utm_campaign, 200), text(e.utm_content, 200), text(e.fbclid, 300),
    text(e.device_type, 20), text(e.viewport, 20), metadata(e.metadata ?? e.metadata_json),
  ];
}

export async function POST(req: Request) {
  if (BOT.test(req.headers.get('user-agent') ?? '')) return new NextResponse(null, { status: 204 });
  if (!allow(`analytics:${clientIp(req)}`, 3000, HOUR)) return NextResponse.json({ error: 'too many events' }, { status: 429 });
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) return NextResponse.json({ error: 'body too large' }, { status: 413 });

  let body: any = null;
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY) return NextResponse.json({ error: 'body too large' }, { status: 413 });
    body = JSON.parse(raw);
  } catch {}
  const list: unknown[] = Array.isArray(body?.events) ? body.events : [body];
  if (list.length > MAX_EVENTS) return NextResponse.json({ error: `at most ${MAX_EVENTS} events` }, { status: 400 });
  const rows = list.map(row).filter((r) => r !== null);
  if (!rows.length) return NextResponse.json({ error: 'event_name, session_id, visitor_id and path are required' }, { status: 400 });

  const n = COLUMNS.length;
  const values = rows.map((_, i) => `(${COLUMNS.map((c, j) => `$${i * n + j + 1}${c === 'metadata_json' ? '::jsonb' : ''}`).join(',')})`);
  try {
    await q(`insert into analytics_events (${COLUMNS.join(',')}) values ${values.join(',')}`, rows.flat());
  } catch (e) {
    console.error('[analytics] insert failed', e);
    return NextResponse.json({ error: 'not stored' }, { status: 500 });
  }
  return new NextResponse(null, { status: 204 });
}
