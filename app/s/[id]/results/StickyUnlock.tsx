'use client';

import { useEffect, useState } from 'react';
import { trackBehavior } from '@/lib/analytics-client';
import { YEARLY, YEARLY_PRICE, money } from '@/lib/config';
import { FORM_ID, followToCheckout } from '@/lib/unlock';

/** Height of the bar at the bottom: the checkout counts as on screen once it rises above it. */
const STRIP = 88;
const HERO_ID = 'hero-unlock';
/** "$0.99" */
const PRICE = money(YEARLY.amount, YEARLY.currency);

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
        className="btn-primary btn-danger min-h-[60px]! px-4! text-[18px]!"
      >
        <span>{label}</span>
        <span aria-hidden>·</span>
        <span className="num whitespace-nowrap">{YEARLY_PRICE}</span>
      </a>
      <p className="mt-3 text-[13px] leading-snug text-silver">
        {YEARLY_PRICE} (basically free) · Cancel anytime
      </p>
    </div>
  );
}

/**
 * The bar along the bottom, at every width: the price and what it does, nothing else.
 * It steps aside while the button at the top or #checkout-form is on screen (also when the page opens there).
 */
export function StickyUnlock({ scanId }: { scanId: string }) {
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
      <a
        href={`#${FORM_ID}`}
        onClick={(e) => {
          trackBehavior('unlock_cta_clicked', { scanId, surface: 'sticky_bar', price: YEARLY_PRICE });
          followToCheckout(e, { from: 'sticky', tracked: true });
        }}
        className="group mx-auto flex max-w-[1180px] items-center justify-between gap-4 px-5 pt-2.5 md:px-8"
      >
        <span className="min-w-0 truncate text-[15px] text-silver">
          {/* Shorter on a phone, so it is never cut off next to the button */}
          <span className="num text-[16px] font-medium text-ink">{PRICE}</span> · opens <span className="max-[479px]:hidden">right </span>after payment
        </span>
        <span className="btn-primary btn-danger min-h-[48px]! w-auto! shrink-0 px-7! group-hover:bg-[#d91a33] group-active:translate-y-px">Unlock</span>
      </a>
    </div>
  );
}
