import { NextResponse } from 'next/server';
import { q1 } from '@/lib/db';
import { readMagicLink } from '@/lib/magic';
import { setUserSession, VISITOR_COOKIE } from '@/lib/session';
import { APP_URL, IS_PROD } from '@/lib/config';

// Opens a scan from an email link in whatever browser the email app uses.
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const link = await readMagicLink(token);
  // Behind the reverse proxy req.url is the internal origin (https://localhost:3100), so redirects are built from APP_URL.
  // Only the query string is read from the request.
  const url = new URL(req.url);
  if (!link) return NextResponse.redirect(new URL('/', APP_URL));
  const scan = await q1<{ id: string; visitor_id: string; user_id: string | null }>('select id, visitor_id, user_id from scans where id = $1', [link.scanId]);
  if (!scan) return NextResponse.redirect(new URL('/', APP_URL));

  // Sign in only with a link that was issued to the buyer of this scan.
  if (link.userId) {
    const own = await q1('select 1 from purchases where user_id = $1 and scan_id = $2 union all select 1 from scans where id = $2 and user_id = $1 limit 1', [link.userId, scan.id]);
    if (own) await setUserSession(link.userId);
  }
  const dest = new URL(link.next === 'account' ? '/account' : `/s/${scan.id}/${link.next === 'report' ? 'report' : 'results'}`, APP_URL);
  if (link.next !== 'account') {
    // "Open in Safari / Chrome" from an in-app browser (Paywall.tsx → InAppHint) adds from=inapp, ?pay=1 (straight back to the
    // checkout) and the ad's utm/intent values. Only those pass through; everything else on the link is dropped.
    const from = url.searchParams.get('from') === 'inapp' ? 'inapp' : 'email';
    dest.searchParams.set('from', from);
    if (url.searchParams.get('pay') === '1') dest.searchParams.set('pay', '1');
    for (const [k, v] of url.searchParams) if ((k.startsWith('utm_') || k === 'intent') && v.length <= 200) dest.searchParams.set(k, v);
  }
  const res = NextResponse.redirect(dest);
  res.cookies.set(VISITOR_COOKIE, scan.visitor_id, { httpOnly: true, sameSite: 'lax', secure: IS_PROD, path: '/', maxAge: 60 * 60 * 24 * 365 });
  return res;
}
