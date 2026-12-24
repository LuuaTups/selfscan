'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { isAdminPath, setAbVariant, trackBehavior, trackBehaviorOnce } from '@/lib/analytics-client';

const MILESTONES = [25, 50, 75, 100];
type Visit = { path: string; start: number; max: number; sent: number; exited: boolean };

/** How far down the page they scrolled. A page that fits the screen is seen in full, without a scroll. */
function scrollPct(): { pct: number; fits: boolean } {
  const room = document.documentElement.scrollHeight - window.innerHeight;
  if (room <= 4) return { pct: 100, fits: true };
  return { pct: Math.min(100, Math.max(0, Math.round(((window.scrollY + 2) / room) * 100))), fits: false };
}

/** Page views, scroll depth, button taps and page exits, on every page except /admin. */
export function AnalyticsTracker() {
  const pathname = usePathname() ?? '/';
  const visit = useRef<Visit | null>(null);

  function exit() {
    const v = visit.current;
    if (!v || v.exited) return;
    v.exited = true;
    trackBehavior('page_exit', { time_on_page_sec: Math.round((performance.now() - v.start) / 1000), max_scroll_pct: v.max }, v.path);
  }

  useEffect(() => {
    if (visit.current?.path === pathname) return; // Strict Mode runs this twice
    exit();
    visit.current = null;
    if (isAdminPath(pathname)) return;
    visit.current = { path: pathname, start: performance.now(), max: 0, sent: 0, exited: false };
    trackBehavior('page_view', {}, pathname);
  }, [pathname]);

  useEffect(() => {
    let queued = false;
    const measure = () => {
      queued = false;
      const v = visit.current;
      if (!v || v.path !== location.pathname) return; // between two pages
      const { pct, fits } = scrollPct();
      v.max = Math.max(v.max, pct);
      if (fits) return; // nobody scrolled: no milestones
      while (v.sent < MILESTONES.length && v.max >= MILESTONES[v.sent]) trackBehavior('scroll_depth', { depth_pct: MILESTONES[v.sent++] }, v.path);
    };
    const onScroll = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(measure);
    };
    const onClick = (e: MouseEvent) => {
      const el = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-track], .btn-primary') : null;
      if (!el) return;
      const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
      trackBehavior('cta_click', { id: el.dataset.track ?? null, text, href: el.getAttribute('href')?.split('?')[0] ?? null });
    };
    const leave = () => {
      measure();
      exit();
    };
    const onHide = () => document.visibilityState === 'hidden' && leave();

    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('click', onClick, true);
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', leave);
    };
  }, []);

  return null;
}

/** One event when a server-rendered page is shown. With `once`, at most once per browser for that key. */
export function TrackBehavior({ event, metadata, once }: { event: string; metadata?: Record<string, unknown>; once?: string }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    if (once) trackBehaviorOnce(once, event, metadata);
    else trackBehavior(event, metadata);
  }, [event, metadata, once]);
  return null;
}

/** Tags this page's funnel events with the visitor's A/B arm (lib/flags.ts → conv_copy_v1). Set before any child effect reports. */
export function AbVariant({ value }: { value: 'control' | 'curiosity' }) {
  if (typeof window !== 'undefined') setAbVariant(value);
  return null;
}
