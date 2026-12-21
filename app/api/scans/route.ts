import { NextResponse } from 'next/server';
import { createScan, type ScanInput } from '@/lib/createscan';
import { clientIp } from '@/lib/ratelimit';

/** What the homepage needs to show the form again as it was. */
const KEEP = ['hook', 'ref', 'vs', 'fbclid', 'ttclid'] as const;

/** Relative, so it stays on the public host: behind the proxy, this server only knows its own address. */
const seeOther = (path: string) => new Response(null, { status: 303, headers: { Location: path } });

// Two callers: the hydrated form (JSON in, JSON out) and the same form submitted by the browser itself, when our JavaScript
// didn't load or couldn't run (form fields in, a redirect to the scan out).
export async function POST(req: Request) {
  const ip = clientIp(req);
  if (/^(application\/x-www-form-urlencoded|multipart\/form-data)/i.test(req.headers.get('content-type') ?? '')) {
    const form = await req.formData().catch(() => new FormData());
    const body: Record<string, unknown> = Object.fromEntries(form);
    // Always a string here, so an empty field reads as "check your email" and not as a name search.
    const r = await createScan({ ...body, email: String(body.email ?? '').trim() || '-' }, ip, true);
    if ('id' in r) return seeOther(`/s/${r.id}/scan`);
    const back = new URLSearchParams({ scan_error: r.status === 429 ? 'limit' : 'email' });
    // Only a mistyped address goes back into the field: a real one has no business in a URL.
    if (r.status === 400 && typeof body.email === 'string' && body.email) back.set('email', body.email.slice(0, 200));
    for (const k of KEEP) if (typeof body[k] === 'string' && body[k]) back.set(k, String(body[k]).slice(0, 500));
    const intent = body.intentParam || body.intent;
    if (typeof intent === 'string' && intent) back.set('intent', intent.slice(0, 40));
    return seeOther(`/?${back}`);
  }

  const body: ScanInput = (await req.json().catch(() => null)) ?? {};
  const r = await createScan(body, ip);
  return 'id' in r ? NextResponse.json({ id: r.id }) : NextResponse.json({ error: r.error }, { status: r.status });
}
