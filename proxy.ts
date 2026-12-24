import { NextResponse, type NextRequest } from 'next/server';

// Gives every visitor an anonymous id (used for scan ownership, A/B buckets and analytics).
export function proxy(request: NextRequest) {
  if (request.cookies.get('vid')) {
    // Sliding sign-in: every visit pushes the session cookie's expiry out again (yearly plans must stay signed in).
    const sess = request.cookies.get('sess')?.value;
    if (!sess) return NextResponse.next();
    const res = NextResponse.next();
    res.cookies.set('sess', sess, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 400 });
    return res;
  }

  const vid = crypto.randomUUID();
  request.cookies.set('vid', vid); // visible to this same request's server components
  const res = NextResponse.next({ request: { headers: request.headers } });
  res.cookies.set('vid', vid, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  });
  return res;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt|grain.png|fonts/|api/stripe/webhook|api/cron|api/favicon).*)'],
};
