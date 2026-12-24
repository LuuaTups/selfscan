import { NextResponse } from 'next/server';
import { getUser, getVisitorId } from '@/lib/session';
import { track } from '@/lib/track';

// Every event name the browser sends. Anything missing here is dropped with a 400.
const ALLOWED = new Set([
  'screen_view', 'cta_tap', 'share', 'share_fail', 'signin_tap',
  'concern',
  'paywall_plan', 'paywall_bump', 'consent_view', 'consent_tick', 'wallets', 'card_open', 'checkout_error', 'pay_other_method',
  'pay_retry_new_card', 'checkout_3ds_incomplete', 'waiver_prompt',
  'inapp_detected', 'inapp_open_browser_click',
  'checkout_ready', 'checkout_load_error', 'unlock_to_form',
  'upsell_view', 'upsell_decline', 'upsell_click', 'upsell_skip', 'upsell_checkout_ready', 'upsell_paid', 'removal_pack_copy', 'removal_pack_pdf', 'fix_toggle', 'fix_link',
  'ownership_confirm', 'check_source_click', 'locked_row_tap',
  'exit_offer_shown', 'paywall_back_downsell', 'paywall_idle_downsell',
  'plan_toggle', 'dossier_expand',
  'first_win_done', 'report_print', 'share_card_view', 'cancel_reason',
  'share_click', 'share_landing_view',
  'alert_optin_view', 'alert_optin_submit',
]);

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body.name !== 'string' || !ALLOWED.has(body.name)) return NextResponse.json({ ok: false }, { status: 400 });
  const [visitorId, user] = await Promise.all([getVisitorId(), getUser()]);
  await track(body.name, { visitorId, userId: user?.id, scanId: typeof body.scanId === 'string' ? body.scanId : null }, body.props ?? {});
  return NextResponse.json({ ok: true });
}
