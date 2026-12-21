'use client';

import { useEffect, useState } from 'react';
import { trackBehavior } from '@/lib/analytics-client';
import { YEARLY_PRICE } from '@/lib/config';
import { FORM_ID, followToCheckout } from '@/lib/unlock';

/** Height of the bar at the bottom: the checkout counts as on screen once it rises above it. */
const STRIP = 88;
const HERO_ID = 'hero-unlock';

/** The main button at the top of the results, with the one price. */
export function HeroUnlock({ scanId, label }: { scanId: string; label: string }) {
  return (
    <div id={HERO_ID}>
      <a
        href={`#${FORM_ID}`}
        onClick={(e) => {
          trackBehavior('unlock_cta_clicked', { scanId, surface: 'results_header', price: YEARLY_PRICE });
          followToCheckout(e, { from: 'results_header', tracked: true });
        }}
        className="btn-primary btn-danger min-h-[60px]! px-4! text-[17px]!"
      >
        <span>{label}</span>
        <span aria-hidden>·</span>
        <span className="num whitespace-nowrap">{YEARLY_PRICE}</span>
      </a>
      <p className="mt-2 text-center text-[12px] leading-snug text-mute">
        {YEARLY_PRICE} (basically free) · Cancel in 2 clicks
      </p>
    </div>
  );
}

/**
 * The bar along the bottom, at every width: what was found, one tap left, and what that costs.
 * It steps aside while the button at the top or #checkout-form is on screen (also when the page opens there).
 */
export function StickyUnlock({
  scanId,
  title,
  status,
  found,
  label,
}: {
  scanId: string;
  /** "Publicly exposed" */
  title: string;
  /** "14 signals found" */
  status: string;
  /** Something was found: the dot is red. */
  found: boolean;
  /** "Unlock all 8 results" */
  label: string;
}) {
  /** What is on screen. null until the first measurement, so the bar never flashes over a checkout that is already in view. */
  const [seen, setSeen] = useState<{ hero: boolean; checkout: boolean } | null>(null);

  useEffect(() => {
    const at = { hero: false, checkout: false };
    const ids = { [HERO_ID]: 'hero', [FORM_ID]: 'checkout' } as const;
    const o = new IntersectionObserver(
      (es) => {
        for (const e of es) at[ids[e.target.id as keyof typeof ids]] = e.isIntersecting;
        setSeen({ ...at });
      },
      { rootMargin: `0px 0px -${STRIP}px 0px` },
    );
    for (const id of Object.keys(ids)) {
      const el = document.getElementById(id);
      if (el) o.observe(el);
    }
    return () => o.disconnect();
  }, []);

  const show = !!seen && !seen.hero && !seen.checkout;
  return (
    <div inert={!show} style={{ bottom: 'var(--consent-h, 0px)' }} className={`unlock-bar fixed inset-x-0 z-50 ${show ? '' : 'invisible translate-y-full opacity-0'}`}>
      <div className="mx-auto flex max-w-[1180px] items-center justify-between gap-6 px-3 pt-2.5 sm:px-5 md:px-8">
        <p className="flex min-w-0 items-center gap-3 text-[15px] font-medium tracking-tight max-sm:sr-only">
          <span className={`h-2 w-2 shrink-0 ${found ? 'bg-danger' : 'bg-warn-ink'}`} aria-hidden />
          <span className="truncate">
            <span className="text-ink">{title}</span> {status && <span className="text-mute">· {status}</span>}
          </span>
        </p>
        <a
          href={`#${FORM_ID}`}
          onClick={(e) => {
            trackBehavior('unlock_cta_clicked', { scanId, surface: 'sticky_bar', price: YEARLY_PRICE });
            followToCheckout(e, { from: 'sticky', tracked: true });
          }}
          className="btn-primary btn-danger whitespace-nowrap px-4! sm:w-auto! sm:shrink-0 sm:px-7!"
        >
          <span>{label}</span>
          <span aria-hidden>·</span>
          <span className="num whitespace-nowrap">{YEARLY_PRICE}</span>
        </a>
      </div>
    </div>
  );
}
