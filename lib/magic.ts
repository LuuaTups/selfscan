import 'server-only';
import { SignJWT, jwtVerify } from 'jose';
import { APP_URL } from './config';
import { secret } from './session';

// Signed links in emails. They work in any browser — people scan inside TikTok/Instagram but open email in Safari/Gmail.

/**
 * userId: only for links that go to the buyer (receipt, renewal, alerts). Those sign the buyer in.
 * Links without it (e.g. "email me my results" before buying) only reopen the scan — never the paid report,
 * so a mistyped email address can't hand someone else the full report later.
 */
export async function magicLink(scanId: string, next: 'results' | 'report' | 'account' = 'results', userId?: string) {
  const token = await new SignJWT({ s: scanId, n: next, ...(userId ? { u: userId } : {}) })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('35d')
    .sign(secret());
  return `${APP_URL}/r/${token}`;
}

/**
 * "Open in Safari / Chrome" from an in-app browser (Paywall.tsx → InAppHint): the other browser has none of this one's
 * cookies, so a plain /s/<id>/results link would not open there. Same as an emailed results link — reopens the scan only,
 * never signs anyone in or opens a paid report — but short-lived, because it is copied around by hand.
 */
export async function handoffPath(scanId: string) {
  const token = await new SignJWT({ s: scanId, n: 'results' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('2h')
    .sign(secret());
  return `/r/${token}`; // a path: the browser adds its own origin
}

export async function readMagicLink(token: string): Promise<{ scanId: string; next: string; userId: string | null } | null> {
  try {
    const { payload } = await jwtVerify(token, secret());
    return typeof payload.s === 'string' ? { scanId: payload.s, next: String(payload.n ?? 'results'), userId: typeof payload.u === 'string' ? payload.u : null } : null;
  } catch {
    return null;
  }
}

/** One-click unsubscribe from reminder emails (no login, any browser). */
export async function unsubscribeLink(scanId: string) {
  const token = await new SignJWT({ u: scanId }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('60d').sign(secret());
  return `${APP_URL}/api/unsubscribe?t=${token}`;
}

/**
 * Unsubscribe from leak alerts only (lib/leak-alerts.ts). Its own claim (`la`), so it can't be read as a reminder or magic
 * token and the other way round. No expiry: an alert can come many months after the email that carried the link.
 */
export async function leakAlertUnsubscribeLink(optinId: string) {
  const token = await new SignJWT({ la: optinId }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().sign(secret());
  return `${APP_URL}/api/leak-alerts/unsubscribe?t=${token}`;
}

export async function readLeakAlertUnsubscribe(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, secret());
    return typeof payload.la === 'string' ? payload.la : null;
  } catch {
    return null;
  }
}

export async function readUnsubscribe(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, secret());
    return typeof payload.u === 'string' ? payload.u : null;
  } catch {
    return null;
  }
}
