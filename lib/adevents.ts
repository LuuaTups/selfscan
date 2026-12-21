import 'server-only';
import { clientIp } from './ratelimit';
import { createHash } from 'node:crypto';

// Server-side conversion events for the ad platforms (Meta Conversions API, TikTok Events API).
// These let the ad algorithms optimise for real purchases, even when the browser pixel is blocked.
// Sent only for visitors who accepted ad cookies. Every event carries an event_id that matches the
// browser pixel's, so each platform counts it once.
//
//   NEXT_PUBLIC_META_PIXEL_ID + META_CAPI_TOKEN        (Events Manager → Settings → Conversions API)
//   NEXT_PUBLIC_TIKTOK_PIXEL_ID + TIKTOK_EVENTS_TOKEN  (TikTok Events Manager → Settings → Events API)

export type AdEvent = 'ViewContent' | 'InitiateCheckout' | 'AddPaymentInfo' | 'Purchase' | 'Lead';

const TIKTOK_NAME: Record<AdEvent, string> = {
  ViewContent: 'ViewContent',
  InitiateCheckout: 'InitiateCheckout',
  AddPaymentInfo: 'AddPaymentInfo',
  Purchase: 'CompletePayment',
  Lead: 'SubmitForm',
};

const sha = (v: string) => createHash('sha256').update(v.trim().toLowerCase()).digest('hex');

export type AdContext = {
  ip?: string | null;
  userAgent?: string | null;
  url?: string | null;
  fbp?: string | null; // _fbp cookie set by the Meta pixel
  fbclid?: string | null; // from the ad click, stored with the scan
  ttclid?: string | null;
  ttp?: string | null; // _ttp cookie set by the TikTok pixel
  email?: string | null;
  externalId?: string | null;
};

export function adContextFromRequest(req: Request, extra: Partial<AdContext> = {}): AdContext {
  const cookie = req.headers.get('cookie') ?? '';
  const get = (n: string) => cookie.match(new RegExp(`(?:^|; )${n}=([^;]+)`))?.[1] ?? null;
  return {
    ip: clientIp(req),
    userAgent: req.headers.get('user-agent'),
    url: req.headers.get('referer'),
    fbp: get('_fbp'),
    ttp: get('_ttp'),
    ...extra,
  };
}

export function hasAdConsent(req: Request) {
  return /(?:^|; )ads_consent=1(?:;|$)/.test(req.headers.get('cookie') ?? '');
}

export async function sendAdEvent(event: AdEvent, eventId: string, ctx: AdContext, data: { value?: number; currency?: string } = {}) {
  const jobs: Promise<unknown>[] = [];
  const time = Math.floor(Date.now() / 1000);
  const value = data.value != null ? data.value / 100 : undefined;
  const currency = data.currency?.toUpperCase();

  const metaPixel = process.env.NEXT_PUBLIC_META_PIXEL_ID;
  const metaToken = process.env.META_CAPI_TOKEN;
  if (metaPixel && metaToken) {
    const fbc = ctx.fbclid ? `fb.1.${Date.now()}.${ctx.fbclid}` : undefined;
    const body = {
      data: [
        {
          event_name: event,
          event_time: time,
          event_id: eventId,
          action_source: 'website',
          event_source_url: ctx.url ?? undefined,
          user_data: {
            client_ip_address: ctx.ip ?? undefined,
            client_user_agent: ctx.userAgent ?? undefined,
            fbp: ctx.fbp ?? undefined,
            fbc,
            em: ctx.email ? [sha(ctx.email)] : undefined,
            external_id: ctx.externalId ? [sha(ctx.externalId)] : undefined,
          },
          custom_data: value != null ? { value, currency } : undefined,
        },
      ],
      ...(process.env.META_TEST_EVENT_CODE ? { test_event_code: process.env.META_TEST_EVENT_CODE } : {}),
    };
    const v = process.env.META_API_VERSION || 'v23.0';
    jobs.push(
      fetch(`https://graph.facebook.com/${v}/${metaPixel}/events?access_token=${encodeURIComponent(metaToken)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      }).then(async (r) => (r.ok ? null : console.warn('[meta capi]', r.status, (await r.text()).slice(0, 200)))),
    );
  }

  const ttPixel = process.env.NEXT_PUBLIC_TIKTOK_PIXEL_ID;
  const ttToken = process.env.TIKTOK_EVENTS_TOKEN;
  if (ttPixel && ttToken) {
    const body = {
      event_source: 'web',
      event_source_id: ttPixel,
      data: [
        {
          event: TIKTOK_NAME[event],
          event_time: time,
          event_id: eventId,
          user: {
            ip: ctx.ip ?? undefined,
            user_agent: ctx.userAgent ?? undefined,
            ttclid: ctx.ttclid ?? undefined,
            ttp: ctx.ttp ?? undefined,
            email: ctx.email ? sha(ctx.email) : undefined,
            external_id: ctx.externalId ? sha(ctx.externalId) : undefined,
          },
          page: ctx.url ? { url: ctx.url } : undefined,
          properties: value != null ? { value, currency, content_type: 'product' } : undefined,
        },
      ],
    };
    jobs.push(
      fetch('https://business-api.tiktok.com/open_api/v1.3/event/track/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Access-Token': ttToken },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      }).then(async (r) => (r.ok ? null : console.warn('[tiktok events]', r.status, (await r.text()).slice(0, 200)))),
    );
  }
  await Promise.allSettled(jobs);
}
