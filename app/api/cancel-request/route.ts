import { NextResponse, after } from 'next/server';
import { getUser } from '@/lib/session';
import { isEmail, normalizeEmail } from '@/lib/target';
import { HOUR, allowAll, clientIp } from '@/lib/ratelimit';
import { confirmToCustomer, matchSubscription, notifyOwner, recordCancelRequest, type CancelSource } from '@/lib/cancel-requests';

// Cancellation by request (/account and /cancel). Stores the request, emails the owner and confirms to the customer.
// Never calls Stripe: the owner cancels by hand. The answer is the same whether or not the email matched a subscription.
const OK = () => NextResponse.json({ ok: true });

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 400 });

  // Honeypot: a field people never see. Bots that fill it get the normal answer and nothing is stored or sent.
  if (typeof body.website === 'string' && body.website.trim()) return OK();

  const email = normalizeEmail(body.email);
  if (!isEmail(email)) return NextResponse.json({ error: 'Enter the email address you subscribed with.' }, { status: 400 });
  const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 1000) || null : null;
  const source: CancelSource = body.source === '/account' ? '/account' : '/cancel';

  const ip = clientIp(req);
  if (!allowAll([[`cancelreq:ip:${ip}`, 5, HOUR], [`cancelreq:email:${email}`, 3, 24 * HOUR]])) {
    return NextResponse.json({ error: 'Too many requests. Please wait a while, or email support.' }, { status: 429 });
  }

  const user = await getUser().catch(() => null);
  const match = await matchSubscription(email, user?.id ?? null).catch((e) => {
    console.error('[cancel-request] match', String(e).slice(0, 200));
    return null;
  });
  const r = await recordCancelRequest({ email, source, reason, ip, match, userId: user?.id ?? null });

  // Emails never fail the request: it is stored and shows on /admin either way. Sent after the response (the SMTP queue is slow).
  after(async () => {
    await notifyOwner({ email, source, reason, match, createdAt: r.createdAt });
    await confirmToCustomer(r.id, email).catch((e) => console.error('[cancel-request] confirm', String(e).slice(0, 200)));
  });
  return OK();
}
