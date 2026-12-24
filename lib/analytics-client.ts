// First-party behaviour tracking, browser side. Sends to our own /api/analytics/event, never to a third party.
// Nothing in here may throw or delay a tap: every storage and network call is allowed to fail.
// Never put an email, a name or anything typed into `metadata`.

type Attribution = { utm_source?: string; utm_medium?: string; utm_campaign?: string; utm_content?: string; fbclid?: string; referrer?: string };
type Payload = Attribution & {
  event_name: string;
  session_id: string;
  visitor_id: string;
  path: string;
  device_type: string;
  viewport: string;
  metadata: Record<string, unknown>;
};

const ENDPOINT = '/api/analytics/event';
const ATTR_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'fbclid'] as const;

/** Used when storage is blocked (private mode, some in-app browsers): ids then last as long as the page. */
const memory = new Map<string, string>();

function stored(kind: 'localStorage' | 'sessionStorage', key: string, make: () => string): string {
  try {
    const had = window[kind].getItem(key);
    if (had) return had;
    const value = memory.get(key) ?? make();
    memory.set(key, value);
    window[kind].setItem(key, value);
    return value;
  } catch {
    const value = memory.get(key) ?? make();
    memory.set(key, value);
    return value;
  }
}

function uuid(): string {
  try {
    return crypto.randomUUID(); // only on https and localhost
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
  }
}

/** Where they came from: another site only, without its query string. */
function externalReferrer(): string | undefined {
  try {
    const u = new URL(document.referrer);
    return u.host === location.host ? undefined : u.origin + u.pathname;
  } catch {
    return undefined;
  }
}

/** First touch: read from the landing URL once per session, then kept, so it survives the pages that drop the query. */
function attribution(): Attribution {
  const raw = stored('sessionStorage', 'mirror_attr', () => {
    const q = new URLSearchParams(location.search);
    const a: Attribution = { referrer: externalReferrer() };
    for (const k of ATTR_KEYS) a[k] = q.get(k) || undefined;
    return JSON.stringify(a);
  });
  try {
    return JSON.parse(raw) as Attribution;
  } catch {
    return {};
  }
}

const deviceType = (w: number) => (w < 768 ? 'mobile' : w < 1024 ? 'tablet' : 'desktop');

export const isAdminPath = (path: string) => /^\/admin(\/|$)/.test(path);

// Events of one tick leave together, in order: a page view and what the page reports on mount are one request.
let queue: Payload[] = [];

function flush() {
  const events = queue;
  queue = [];
  if (!events.length) return;
  const body = JSON.stringify({ events });
  try {
    if (navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: 'application/json' }))) return;
  } catch {}
  try {
    fetch(ENDPOINT, { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {});
  } catch {}
}

/** The funnel steps compared between the arms of the running A/B test (lib/flags.ts → conv_copy_v1). */
const AB_EVENTS = new Set(['results_viewed', 'paywall_viewed', 'unlock_cta_clicked', 'checkout_started', 'checkout_completed', 'pay_retry_new_card', 'checkout_3ds_incomplete']);
const AB_KEY = 'mirror_ab_conv_copy_v1';
let abVariant: string | null = null;

/** The visitor's arm, as the server bucketed it. Every AB_EVENTS event after this carries it as `ab_variant`. */
export function setAbVariant(v: 'control' | 'curiosity') {
  abVariant = v;
  try {
    sessionStorage.setItem(AB_KEY, v);
  } catch {}
}
function currentAbVariant(): string | null {
  if (abVariant) return abVariant;
  try {
    return sessionStorage.getItem(AB_KEY);
  } catch {
    return null;
  }
}

/** Records one event. `path` is only for events about a page that was just left. */
export function trackBehavior(eventName: string, metadata: Record<string, unknown> = {}, path?: string) {
  try {
    if (typeof window === 'undefined') return;
    const at = path ?? location.pathname;
    if (isAdminPath(at)) return;
    if (AB_EVENTS.has(eventName) && metadata.ab_variant === undefined) {
      const v = currentAbVariant();
      if (v) metadata = { ...metadata, ab_variant: v };
    }
    queue.push({
      ...attribution(),
      event_name: eventName,
      session_id: stored('sessionStorage', 'mirror_sid', uuid),
      visitor_id: stored('localStorage', 'mirror_vid', uuid),
      path: at,
      device_type: deviceType(window.innerWidth),
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      metadata,
    });
    if (queue.length === 1) queueMicrotask(flush);
    else if (queue.length >= 50) flush();
  } catch {}
}

/** The same, but at most once per browser for `key` (a purchase is reported by the checkout or by the report page, whichever gets there). */
export function trackBehaviorOnce(key: string, eventName: string, metadata: Record<string, unknown> = {}) {
  const k = `mirror_once_${key}`;
  if (memory.has(k)) return;
  memory.set(k, '1');
  try {
    if (localStorage.getItem(k)) return;
    localStorage.setItem(k, '1');
  } catch {}
  trackBehavior(eventName, metadata);
}

/** basic_year_0_99 */
export function planCode(plan: string, amountCents: number) {
  return `${plan}_${(amountCents / 100).toFixed(2).replace('.', '_')}`;
}
