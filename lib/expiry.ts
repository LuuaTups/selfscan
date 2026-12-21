// How long a report stays open after its scan was created. Client-safe on purpose (no 'server-only'): the server writes
// scans.expires_at with it, and client components can count down to that same moment.

export const REPORT_TTL_HOURS = 24;

type When = Date | string | number;

/** The moment a report created at `from` (default: now) expires. */
export function expiresAt(from: When = new Date()): Date {
  return new Date(new Date(from).getTime() + REPORT_TTL_HOURS * 3_600_000);
}

/** True from the expiry moment on. A missing or unreadable date never counts as expired. */
export function isExpired(expiresAtValue: When | null | undefined, now: Date = new Date()): boolean {
  if (expiresAtValue == null) return false;
  const at = new Date(expiresAtValue).getTime();
  return !Number.isNaN(at) && now.getTime() >= at;
}
