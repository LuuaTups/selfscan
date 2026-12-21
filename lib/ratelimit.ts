import 'server-only';

// In-process sliding-window limiter (one PM2 instance on Zone, so memory is the shared state).
// Used where abuse costs money or reputation: card testing on checkout, email sending, search credits.

const g = globalThis as unknown as { __rl?: Map<string, number[]> };
const hits: Map<string, number[]> = (g.__rl ??= new Map<string, number[]>());

/** Records a hit and returns false when `key` already had `max` hits in the last `windowMs`. */
export function allow(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => t > now - windowMs);
  if (list.length >= max) {
    hits.set(key, list);
    return false;
  }
  list.push(now);
  hits.set(key, list);
  if (hits.size > 50_000) for (const [k, v] of hits) if (!v.some((t) => t > now - 3_600_000)) hits.delete(k);
  return true;
}

/**
 * The visitor's IP as seen by our own reverse proxy. Apache appends the real address to X-Forwarded-For,
 * so the LAST entry is trustworthy; the first one is whatever the client sent (spoofable).
 */
export function clientIp(req: { headers: Pick<Headers, 'get'> }): string {
  const xff = (req.headers.get('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return xff[xff.length - 1] || req.headers.get('x-real-ip') || 'unknown';
}

/** All limits must pass; every key is counted. */
export function allowAll(rules: [key: string, max: number, windowMs: number][]): boolean {
  let ok = true;
  for (const [k, m, w] of rules) if (!allow(k, m, w)) ok = false;
  return ok;
}

export const HOUR = 3_600_000;
