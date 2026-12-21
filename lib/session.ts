import 'server-only';
import { cookies } from 'next/headers';
import { SignJWT, jwtVerify } from 'jose';
import { IS_PROD } from './config';
import { q1 } from './db';

export const VISITOR_COOKIE = 'vid';
const SESSION_COOKIE = 'sess';

export function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s) {
    if (IS_PROD) throw new Error('SESSION_SECRET is required in production');
    return new TextEncoder().encode('dev-only-insecure-session-secret-change-me');
  }
  return new TextEncoder().encode(s);
}

export async function getVisitorId(): Promise<string> {
  // proxy.ts guarantees this cookie on every page/API request.
  return (await cookies()).get(VISITOR_COOKIE)?.value ?? 'anon';
}

export type User = {
  id: string;
  provider: string;
  email: string | null;
  name: string | null;
  stripe_customer_id: string | null;
  referral_code: string | null;
  marketing_opt_in: boolean;
};

export async function getUser(): Promise<User | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    if (typeof payload.sub !== 'string') return null;
    return await q1<User>(
      'select id, provider, email, name, stripe_customer_id, referral_code, marketing_opt_in from users where id = $1',
      [payload.sub],
    );
  } catch {
    return null;
  }
}

export async function setUserSession(userId: string) {
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime('400d')
    .sign(secret());
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: IS_PROD,
    path: '/',
    maxAge: 60 * 60 * 24 * 400,
  });
}

export async function clearSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** No sign-up: the buyer's account is created silently at checkout and filled from the payment details. */
export async function ensureUser(visitorId: string): Promise<User> {
  const existing = await getUser();
  if (existing) return existing;
  const { id, referralCode } = await import('./ids');
  const { q } = await import('./db');
  const userId = id('u');
  await q(
    `insert into users (id, provider, provider_sub, referral_code) values ($1,'checkout',$2,$3)
     on conflict (provider, provider_sub) do nothing`,
    [userId, `${visitorId}:${userId}`, referralCode()],
  );
  await q('update scans set user_id = $1 where visitor_id = $2 and user_id is null', [userId, visitorId]);
  await setUserSession(userId);
  return (await q1<User>(
    'select id, provider, email, name, stripe_customer_id, referral_code, marketing_opt_in from users where id = $1',
    [userId],
  ))!;
}
