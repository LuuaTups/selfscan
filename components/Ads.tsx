'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

// Meta + TikTok browser pixels, loaded only after the visitor accepts ad cookies.
// adEvent() fires the pixel AND asks the server to send the same event (same event id) through the
// Conversions API / Events API, so blocked pixels still count.

declare global {
  interface Window {
    fbq?: any;
    _fbq?: any;
    ttq?: any;
    TiktokAnalyticsObject?: string;
  }
}

const META = process.env.NEXT_PUBLIC_META_PIXEL_ID;
const TIKTOK = process.env.NEXT_PUBLIC_TIKTOK_PIXEL_ID;
const TT_NAME: Record<string, string> = { Purchase: 'CompletePayment', Lead: 'SubmitForm' };

export type AdEventName = 'ViewContent' | 'InitiateCheckout' | 'AddPaymentInfo' | 'Purchase' | 'Lead';

const consented = () => typeof document !== 'undefined' && /(?:^|; )ads_consent=1(?:;|$)/.test(document.cookie);
const declined = () => /(?:^|; )ads_consent=0(?:;|$)/.test(document.cookie);
const CONSENT_MODE = process.env.NEXT_PUBLIC_CONSENT_MODE === 'eu' ? 'eu' : 'all';
const setConsent = (v: '1' | '0') => (document.cookie = `ads_consent=${v}; path=/; max-age=${60 * 60 * 24 * 180}; samesite=lax`);
/** Browser signal "do not sell or share my data" (Global Privacy Control). */
const gpc = () => typeof navigator !== 'undefined' && (navigator as any).globalPrivacyControl === true;
function inEurope() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
    return !tz || tz.startsWith('Europe/') || ['Atlantic/Canary', 'Atlantic/Madeira', 'Atlantic/Azores', 'Atlantic/Reykjavik', 'Atlantic/Faroe', 'Asia/Nicosia', 'Asia/Famagusta', 'Arctic/Longyearbyen'].includes(tz);
  } catch {
    return true;
  }
}

/** Footer link: "Do not sell or share my personal information" — turns ad measurement off for this browser. */
export function PrivacyChoices() {
  const [off, setOff] = useState(false);
  useEffect(() => setOff(/(?:^|; )ads_consent=0/.test(document.cookie)), []);
  if (!META && !TIKTOK) return null;
  return off ? (
    <span>Ad measurement is off</span>
  ) : (
    <button
      className="text-left hover:text-ink"
      onClick={() => {
        setConsent('0');
        setOff(true);
        location.reload();
      }}
    >
      Do not sell or share my info
    </button>
  );
}

function loadPixels() {
  if (META && !window.fbq) {
    /* eslint-disable */
    (function (f: any, b: any, e: any, v: any) {
      if (f.fbq) return;
      const n: any = (f.fbq = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
      });
      if (!f._fbq) f._fbq = n;
      n.push = n; n.loaded = true; n.version = '2.0'; n.queue = [];
      const t = b.createElement(e); t.async = true; t.src = v;
      b.head.appendChild(t);
    })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    window.fbq.disablePushState = true; // we send PageView on route changes ourselves (ConsentBar); the pixel would add a second one
    window.fbq('set', 'autoConfig', false, META); // no automatic button-text events / advanced matching
    window.fbq('init', META);
    window.fbq('track', 'PageView');
  }
  if (TIKTOK && !window.ttq) {
    (function (w: any, d: any, t: string) {
      w.TiktokAnalyticsObject = t;
      const ttq: any = (w[t] = w[t] || []);
      ttq.methods = ['page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias', 'group', 'enableCookie', 'disableCookie', 'holdConsent', 'revokeConsent', 'grantConsent'];
      ttq.setAndDefer = function (o: any, m: string) { o[m] = function () { o.push([m].concat(Array.prototype.slice.call(arguments, 0))); }; };
      for (const m of ttq.methods) ttq.setAndDefer(ttq, m);
      ttq.load = function (id: string) {
        const s = d.createElement('script'); s.async = true;
        s.src = `https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=${id}&lib=${t}`;
        d.head.appendChild(s);
      };
      ttq.load(TIKTOK);
      ttq.page();
    })(window, document, 'ttq');
    /* eslint-enable */
  }
}

/**
 * NEXT_PUBLIC_CONSENT_MODE=eu, outside Europe (EU/EEA/UK/CH by time zone): measurement is on by default, with an opt-out link
 * in the footer and Global Privacy Control respected. Synchronous, and called from adEvent() too: a page's own effects can run
 * before ConsentBar's, and the first ViewContent or Lead must not be lost to that.
 */
function ensureAutoConsent() {
  if ((!META && !TIKTOK) || CONSENT_MODE !== 'eu' || consented() || declined() || gpc() || inEurope()) return;
  setConsent('1');
  loadPixels();
}

export function adEvent(name: AdEventName, opts: { scanId?: string; value?: number; currency?: string; eventId?: string; serverSide?: boolean } = {}) {
  if (typeof document === 'undefined' || (!META && !TIKTOK)) return;
  ensureAutoConsent();
  if (!consented()) return;
  loadPixels(); // already there, unless this runs before ConsentBar on a returning visit
  const eventId = opts.eventId ?? `${name}-${opts.scanId ?? 'x'}-${Math.random().toString(36).slice(2, 10)}`;
  const params = opts.value != null ? { value: opts.value / 100, currency: (opts.currency ?? 'usd').toUpperCase() } : {};
  try {
    window.fbq?.('track', name, params, { eventID: eventId });
    window.ttq?.track(TT_NAME[name] ?? name, params, { event_id: eventId });
  } catch {}
  if (opts.serverSide !== false) {
    const body = JSON.stringify({ name, eventId, scanId: opts.scanId, value: opts.value, currency: opts.currency });
    if (!navigator.sendBeacon?.('/api/adevent', new Blob([body], { type: 'application/json' }))) {
      fetch('/api/adevent', { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {});
    }
  }
}

/** Sends one ad event when a (server-rendered) page opens. Once per mount, whatever re-renders. */
export function TrackAdEvent({ name, scanId, value, currency }: { name: AdEventName; scanId?: string; value?: number; currency?: string }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    adEvent(name, { scanId, value, currency });
  }, [name, scanId, value, currency]);
  return null;
}

/** Small bottom bar. In Europe no pixel loads and nothing is sent to ad platforms until "Accept". Also sends PageView on route changes. */
export function ConsentBar() {
  const pathname = usePathname() ?? '/';
  const [show, setShow] = useState(false);
  const seen = useRef<string | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  // Never on /admin: the pixels would send its address, which can hold the admin key.
  const admin = /^\/admin(\/|$)/.test(pathname);

  useEffect(() => {
    if ((!META && !TIKTOK) || admin) return;
    const first = seen.current === null;
    const moved = seen.current !== pathname;
    seen.current = pathname;
    if (first) {
      ensureAutoConsent();
      if (consented()) loadPixels(); // sends the first PageView
      else if (declined()) return;
      else if (CONSENT_MODE === 'eu' && !inEurope()) setConsent('0'); // Global Privacy Control
      else setShow(true);
    } else if (moved && consented()) {
      try {
        window.fbq?.('track', 'PageView');
        window.ttq?.page();
      } catch {}
    }
  }, [pathname, admin]);

  // The floating unlock button sits above the bar while it is there.
  const visible = show && !admin;
  useEffect(() => {
    if (!visible || !bar.current) return;
    const root = document.documentElement;
    const o = new ResizeObserver(() => root.style.setProperty('--consent-h', `${bar.current?.offsetHeight ?? 0}px`));
    o.observe(bar.current);
    return () => {
      o.disconnect();
      root.style.removeProperty('--consent-h');
    };
  }, [visible]);

  if (!visible) return null;
  const set = (v: '1' | '0') => {
    setConsent(v);
    setShow(false);
    if (v === '1') loadPixels();
  };
  return (
    <div ref={bar} className="fixed inset-x-0 bottom-0 z-40 border-t border-line-strong bg-surface-2/95 px-4 pb-[max(8px,env(safe-area-inset-bottom))] pt-2 text-[12px] backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1116px] items-center gap-2">
        <span className="flex-1 text-mute">We use cookies to measure our ads.</span>
        <button onClick={() => set('0')} className="h-9 rounded-lg border border-line-strong px-3.5 font-medium text-ink hover:bg-surface-3">Decline</button>
        <button onClick={() => set('1')} className="h-9 rounded-lg border border-silver bg-accent px-3.5 font-medium text-accent-ink hover:bg-white">Accept</button>
      </div>
    </div>
  );
}
