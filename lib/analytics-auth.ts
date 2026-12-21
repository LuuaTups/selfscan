import 'server-only';
import { createHash, timingSafeEqual } from 'node:crypto';

// Who may read /admin/analytics: anyone with ADMIN_ANALYTICS_KEY (or ADMIN_KEY when that one isn't set).

export const ANALYTICS_COOKIE = 'mirror_admin_analytics';

const realKey = () => process.env.ADMIN_ANALYTICS_KEY || process.env.ADMIN_KEY || null;
const sha = (s: string) => createHash('sha256').update(s).digest();
const same = (a: string, b: string) => timingSafeEqual(sha(a), sha(b)); // equal lengths, so no length leak

export const analyticsConfigured = () => realKey() !== null;

export function validKey(key: string | null | undefined): boolean {
  const real = realKey();
  return !!real && !!key && same(key, real);
}

/** What the cookie holds: derived from the key, so a leaked cookie doesn't give the key away and a new key ends old sessions. */
export function cookieToken(): string | null {
  const real = realKey();
  return real && sha(`${ANALYTICS_COOKIE}:${real}`).toString('hex');
}

export function validCookie(value: string | null | undefined): boolean {
  const token = cookieToken();
  return !!token && !!value && same(value, token);
}

/** ?key=, x-admin-key, Authorization: Bearer, or the cookie set by POST /api/analytics/auth. */
export function analyticsAuthorized(req: Request): boolean {
  const cookie = (req.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${ANALYTICS_COOKIE}=`));
  return (
    validKey(new URL(req.url).searchParams.get('key')) ||
    validKey(req.headers.get('x-admin-key')) ||
    validKey(req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]) ||
    validCookie(cookie?.slice(ANALYTICS_COOKIE.length + 1))
  );
}
