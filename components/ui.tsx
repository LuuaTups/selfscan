'use client';

import { useEffect, useState } from 'react';
import { track } from './track';

export function TrackView({ screen, scanId, props }: { screen: string; scanId?: string; props?: Record<string, unknown> }) {
  useEffect(() => {
    track('screen_view', { screen, ...props }, scanId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, scanId]);
  return null;
}

export function Spinner({ className = 'h-5 w-5' }: { className?: string }) {
  return <span className={`inline-block animate-spin rounded-full border-2 border-current border-t-transparent ${className}`} aria-label="Loading" />;
}

/** Plain black marks on a transparent background: invisible on our dark cards unless flipped to white. */
const BLACK_MARKS = new Set(['github.com', 'myspace.com']);

/** Source favicon with a letter fallback (no broken images). */
export function Favicon({ domain, size = 20 }: { domain: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (failed)
    return (
      <span style={{ width: size, height: size, fontSize: size * 0.55 }} className="inline-flex shrink-0 items-center justify-center rounded-[2px] bg-surface-3 font-semibold uppercase text-silver">
        {domain[0]}
      </span>
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      // It may have failed before React was listening.
      ref={(el) => {
        if (el?.complete && !el.naturalWidth) setFailed(true);
      }}
      // Same-origin proxy: it answers 200 with a letter mark where DuckDuckGo would 404 (nuwber.com), so no console errors.
      src={`/api/favicon/${encodeURIComponent(domain)}`}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-[2px] ${BLACK_MARKS.has(domain) ? 'invert' : ''}`}
      style={{ width: size, height: size }}
    />
  );
}

export function Avatar({ name, size = 56 }: { name: string; size?: number }) {
  const initials = name.split(' ').filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  return (
    <div style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface-2 text-[15px] font-medium text-silver">
      {initials}
    </div>
  );
}

/** Dev only: never in a production build, and never in the way of a tap. */
export function MockBadge() {
  if (process.env.NODE_ENV === 'production') return null;
  return (
    <div className="pointer-events-none fixed bottom-2 left-2 z-10 num rounded border border-line-strong bg-surface-3 px-2 py-0.5 text-[10px] text-silver">
      Mock data
    </div>
  );
}
