import { NextResponse } from 'next/server';
import { q, q1 } from '@/lib/db';
import { getEntitlement, loadScanApi } from '@/lib/scans';
import { track } from '@/lib/track';
import { isConcern } from '@/lib/config';
import { first50Available } from '@/lib/stripe';

/** The first-year offer appears this long after the first look at the checkout. */
const DOWNSELL_AFTER_S = 40;
/** This look at the checkout gets it as the last chance. Later ones don't, so it really is the last. */
const LAST_CHANCE_VIEW = 3;
/** Why the page asks for the offer early ('abandon'): they looked at the checkout and then left it. Phones never send a mouse exit. */
const ABANDON_TRIGGERS = new Set(['checkout_dismiss', 'wallet_cancel', 'tab_return', 'back', 'mouse']);

// Marks funnel moments: 'paywall' (a look at the checkout, once per page view), 'downsell' (the 40 seconds are up: may the offer be shown?),
// 'abandon' (they looked at the checkout and left it, or closed a wallet sheet: the same offer without the 40 seconds, still once per scan),
// 'checkout_open' (they started to pay: the abandoned-checkout email counts from here), 'concern' (why they're checking: no longer asked, still accepted from tabs opened before that).
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const found = await loadScanApi(id);
  if (!found) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { flag, value } = await req.json().catch(() => ({}));
  const ids = { visitorId: found.visitorId, userId: found.user?.id, scanId: id };
  /** Nothing bought yet, and the offer can really be charged. */
  const offerOpen = async () => (await getEntitlement(found.scan, found.user)).level !== 'full' && (await first50Available());
  if (flag === 'paywall') {
    const v = await q1<{ paywall_views: number; age: string; downsell_shown_at: string | null }>(
      `update scans set paywall_viewed_at = coalesce(paywall_viewed_at, now()), paywall_views = paywall_views + 1 where id = $1
       returning paywall_views, extract(epoch from now() - paywall_viewed_at)::text as age, downsell_shown_at`,
      [id],
    );
    await track('paywall_view', ids, { view: v?.paywall_views });
    if (!v || !(await offerOpen())) return NextResponse.json({ ok: true });
    if (v.paywall_views === LAST_CHANCE_VIEW) {
      await q('update scans set downsell_shown_at = coalesce(downsell_shown_at, now()) where id = $1', [id]);
      await track('downsell_shown', ids, { kind: 'last_chance' });
      return NextResponse.json({ ok: true, offer: 'last_chance' });
    }
    // Not shown yet: the page asks again ('downsell') once the time is up.
    return NextResponse.json({ ok: true, ...(v.downsell_shown_at ? {} : { offerInMs: Math.max(0, Math.ceil((DOWNSELL_AFTER_S - Number(v.age)) * 1000)) }) });
  } else if (flag === 'downsell') {
    if (!(await offerOpen())) return NextResponse.json({ ok: true });
    // Once per scan, whichever tab asks first.
    const won = await q1(
      `update scans set downsell_shown_at = now()
        where id = $1 and downsell_shown_at is null and paywall_viewed_at <= now() - make_interval(secs => $2) returning id`,
      [id, DOWNSELL_AFTER_S],
    );
    if (!won) return NextResponse.json({ ok: true });
    await track('downsell_shown', ids, { kind: 'first_year' });
    return NextResponse.json({ ok: true, offer: 'first_year' });
  } else if (flag === 'abandon' && typeof value === 'string' && ABANDON_TRIGGERS.has(value)) {
    if (!(await offerOpen())) return NextResponse.json({ ok: true });
    // Only after a real look at the checkout, and once per scan whichever way asks first (the 40-second one included).
    const won = await q1(
      `update scans set downsell_shown_at = now() where id = $1 and downsell_shown_at is null and paywall_viewed_at is not null returning id`,
      [id],
    );
    if (!won) return NextResponse.json({ ok: true });
    await track('downsell_shown', ids, { kind: 'first_year', trigger: value });
    return NextResponse.json({ ok: true, offer: 'first_year' });
  } else if (flag === 'checkout_open') {
    await q('update scans set checkout_opened_at = now() where id = $1', [id]);
    await track('checkout_open', ids);
  } else if (flag === 'concern' && isConcern(value)) {
    await q('update scans set concern = $2 where id = $1', [id, value]);
    await track('concern', ids, { concern: value });
  } else return NextResponse.json({ error: 'Unknown flag' }, { status: 400 });
  return NextResponse.json({ ok: true });
}
