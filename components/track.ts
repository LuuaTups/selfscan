'use client';

/** Fire-and-forget analytics event (survives page navigation via sendBeacon). */
export function track(name: string, props: Record<string, unknown> = {}, scanId?: string) {
  const body = JSON.stringify({ name, props, scanId });
  try {
    if (navigator.sendBeacon?.('/api/track', new Blob([body], { type: 'application/json' }))) return;
  } catch {}
  fetch('/api/track', { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {});
}
