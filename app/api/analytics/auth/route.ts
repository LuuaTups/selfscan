import { NextResponse } from 'next/server';
import { ANALYTICS_COOKIE, cookieToken, validKey } from '@/lib/analytics-auth';
import { allow, clientIp, HOUR } from '@/lib/ratelimit';

/** Trades the admin key for an HttpOnly cookie, so the key stays out of URLs and browser history. */
export async function POST(req: Request) {
  if (!allow(`analytics-auth:${clientIp(req)}`, 20, HOUR)) return NextResponse.json({ error: 'Too many tries. Wait an hour.' }, { status: 429 });
  const body = await req.json().catch(() => null);
  if (!validKey(typeof body?.key === 'string' ? body.key.trim() : null)) return NextResponse.json({ error: 'That key is not right.' }, { status: 401 });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ANALYTICS_COOKIE, cookieToken()!, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 30 });
  return res;
}
