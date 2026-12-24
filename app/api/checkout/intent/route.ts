import { NextResponse } from 'next/server';
import { q, q1 } from '@/lib/db';
import { loadScanApi, getEntitlement } from '@/lib/scans';
import { OfferUnavailable, agreedTerms, createCheckout, reuseCheckout, settlePurchase } from '@/lib/checkout';
import { paymentsAllowed } from '@/lib/search';
import { ensureUser } from '@/lib/session';
import { track } from '@/lib/track';
import { first50Available, stripe } from '@/lib/stripe';
import { FIRST50 } from '@/lib/config';
import { isEmail, normalizeEmail } from '@/lib/target';
import { allowAll, clientIp, HOUR } from '@/lib/ratelimit';

const tooMany = () => NextResponse.json({ error: 'Too many payment attempts. Please wait a few minutes and try again.' }, { status: 429 });

/** The buyer saw the offer price, so the flat one is never charged instead: they see it first and tap again. */
const offerGone = () => NextResponse.json({ error: 'The first-year offer isn’t available right now, so nothing was charged. You can still unlock at the regular price.', offerUnavailable: true }, { status: 409 });

export async function POST(req: Request) {
  // Card-testing guard: cheap subscriptions attract bots that try stolen cards one after another.
  const ip = clientIp(req);
  if (!allowAll([[`intent:ip:${ip}`, 12, HOUR], [`intent:ip10m:${ip}`, 5, 10 * 60_000]])) return tooMany();
  const body = await req.json().catch(() => ({}));
  const found = await loadScanApi(String(body.scanId ?? ''));
  if (!found) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { scan, visitorId } = found;
  if (!paymentsAllowed()) return NextResponse.json({ error: 'Payments are disabled while search runs on mock data.' }, { status: 403 });
  if (!allowAll([[`intent:v:${visitorId}`, 8, HOUR]])) return tooMany();
  // Auto-renewal consent (California ARL, card-network rules, TikTok's subscription policy): paying accepts the
  // terms printed next to the pay buttons. The exact text is checked below, before anything is created in Stripe.
  if (body.consent !== true) return NextResponse.json({ error: 'Please accept the subscription terms to continue.' }, { status: 400 });

  // The withdrawal box is required for every buyer, on every payment method. Only an explicit tick counts.
  if (body.withdrawalWaived !== true) return NextResponse.json({ error: 'Tick the instant access box to continue. If you don’t see it, refresh the page.' }, { status: 400 });

  const user = await ensureUser(visitorId);
  const ent = await getEntitlement(scan, user);
  if (ent.level === 'full') return NextResponse.json({ error: 'Already unlocked', unlocked: true }, { status: 409 });

  // One plan at one price. The only offer is FIRST50, for a scan it was really shown on (api/scans/[id]/flag). Any other plan or
  // coupon in the request (an old tab, an old link) is ignored: it can't change what is charged.
  const intro = body.coupon === FIRST50.coupon;
  if (intro && (!scan.downsell_shown_at || !(await first50Available()))) return offerGone();
  // Store (and charge on) only the terms that were actually on screen.
  const consent = agreedTerms(body.consentText, intro);
  if (!consent) return NextResponse.json({ error: 'The subscription terms were updated. Refresh the page and try again.' }, { status: 409 });
  // What they typed at checkout, otherwise the address they scanned.
  const typed = normalizeEmail(body.email);
  const email = isEmail(typed) ? typed : (scan.contact_email ?? (isEmail(scan.name) ? scan.name : null));

  // Earlier attempts for this report, newest first: if one went through, unlock instead of charging again. A retry (a declined
  // card, a second tap) gets the newest unfinished one back when it can still be paid as shown, so a report never collects
  // duplicate subscriptions. Every other unfinished one is retired so its payment form can't be used any more.
  const earlier = await q<{ id: string; stripe_subscription_id: string | null; amount: number }>(
    `select id, stripe_subscription_id, amount from purchases
      where user_id = $1 and scan_id = $2 and kind = 'checkout' and status in ('pending','settling') and created_at > now() - interval '1 day'
      order by created_at desc`,
    [user.id, scan.id],
  );
  let reuse: Awaited<ReturnType<typeof reuseCheckout>> = null;
  for (const o of earlier) {
    const r = await settlePurchase(o.id).catch(() => ({ status: 'pending' as const }));
    if (r.status === 'paid') return NextResponse.json({ error: 'Already unlocked', unlocked: true }, { status: 409 });
    if (!o.stripe_subscription_id) continue;
    const sub = await stripe().subscriptions.retrieve(o.stripe_subscription_id, { expand: ['latest_invoice.confirmation_secret'] });
    // Paid but not granted yet (another request is finishing it): never take a second payment — wait for it.
    if (['active', 'trialing', 'past_due'].includes(sub.status)) {
      return NextResponse.json({ error: 'Your payment is being processed', processing: true, purchaseId: o.id }, { status: 409 });
    }
    if (sub.status !== 'incomplete') continue;
    if (!reuse) {
      reuse = await reuseCheckout({ purchase: { id: o.id, amount: Number(o.amount) }, sub, user, intro, consent, consentIp: ip, email }).catch((e) => {
        console.error('[checkout] reuse check failed', String(e));
        return null;
      });
      if (reuse) continue;
    }
    await stripe().subscriptions.cancel(sub.id); // throws → no new checkout, the client shows an error
    await q(`update purchases set status = 'abandoned' where id = $1 and status = 'pending'`, [o.id]);
  }
  if (reuse) {
    await track('checkout_start', { visitorId, userId: user.id, scanId: scan.id }, { plan: 'basic_year', amount: reuse.amount, reused: true, ...(intro ? { offer: FIRST50.coupon } : {}) });
    return NextResponse.json(reuse);
  }

  try {
    const r = await createCheckout({ scan, user, consent, withdrawalWaived: true, intro, consentIp: ip, email });
    await track('checkout_start', { visitorId, userId: user.id, scanId: scan.id }, { plan: 'basic_year', amount: r.amount, ...(intro ? { offer: FIRST50.coupon } : {}) });
    return NextResponse.json(r);
  } catch (e: any) {
    if (e instanceof OfferUnavailable) return offerGone();
    console.error('[checkout]', e);
    return NextResponse.json({ error: e?.message ?? 'Payment could not start' }, { status: 500 });
  }
}
