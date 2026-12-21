import { NextResponse } from 'next/server';
import { q1 } from '@/lib/db';
import { readMagicLink } from '@/lib/magic';
import { setUserSession, VISITOR_COOKIE } from '@/lib/session';
import { IS_PROD } from '@/lib/config';

// Opens a scan from an email link in whatever browser the email app uses.
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const link = await readMagicLink(token);
  const url = new URL(req.url);
  if (!link) return NextResponse.redirect(new URL('/', url));
  const scan = await q1<{ id: string; visitor_id: string; user_id: string | null }>('select id, visitor_id, user_id from scans where id = $1', [link.scanId]);
  if (!scan) return NextResponse.redirect(new URL('/', url));

  // Sign in only with a link that was issued to the buyer of this scan.
  if (link.userId) {
    const own = await q1('select 1 from purchases where user_id = $1 and scan_id = $2 union all select 1 from scans where id = $2 and user_id = $1 limit 1', [link.userId, scan.id]);
    if (own) await setUserSession(link.userId);
  }
  const dest = link.next === 'account' ? '/account' : `/s/${scan.id}/${link.next === 'report' ? 'report' : 'results'}?from=email`;
  const res = NextResponse.redirect(new URL(dest, url));
  res.cookies.set(VISITOR_COOKIE, scan.visitor_id, { httpOnly: true, sameSite: 'lax', secure: IS_PROD, path: '/', maxAge: 60 * 60 * 24 * 365 });
  return res;
}
