import 'server-only';
import { timingSafeEqual } from 'node:crypto';

/** The /admin key (ADMIN_KEY), compared in constant time. Shared by the /admin page and the admin API routes. */
export function adminAuthorized(key: unknown): boolean {
  const real = process.env.ADMIN_KEY;
  if (!real || typeof key !== 'string' || !key || key.length !== real.length) return false;
  return timingSafeEqual(Buffer.from(key), Buffer.from(real));
}
