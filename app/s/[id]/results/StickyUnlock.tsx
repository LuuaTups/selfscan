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
        className="btn-primary btn-danger min-h-[58px]! flex-wrap! gap-x-2! gap-y-0.5! px-4! py-2! text-center text-[17px]! leading-tight sm:text-[18px]!"
      >
        <span className="min-w-0 text-balance">{label}</span>
        {/* One unbreakable token: the "·" never starts a line on its own. */}
        <span className="whitespace-nowrap">
          <span aria-hidden>· </span>
          <span className="num">{YEARLY_PRICE}</span>
        </span>
      </a>
      <p className="mt-2 text-[13px] leading-snug text-silver">
        {PRICE} a year, flat · renews at {PRICE}/year · cancel anytime
      </p>
    </div>
  );
}

/**
 * The bar along the bottom: what was matched, the price and the way in, nothing else. On a phone it is there from the first
 * screen; on a wider screen it waits until the button at the top has scrolled away. It always steps aside while #checkout-form
 * is on screen (also when the page opens there), so it never covers the pay button.
 */
export function StickyUnlock({ scanId, summary, cta }: { scanId: string; /** real counts of this scan, e.g. "14 results matched" */ summary: string; cta: string }) {
  /** What is on screen. null until the first measurement, so the bar never flashes over a checkout that is already in view. */
  const [seen, setSeen] = useState<{ hero: boolean; checkout: boolean } | null>(null);
  const [wide, setWide] = useState(false);

  useEffect(() => {
    const m = window.matchMedia('(min-width: 768px)');
    const on = () => setWide(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);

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

  const show = !!seen && !seen.checkout && !(wide && seen.hero);
  return (
    <div inert={!show} style={{ bottom: 'var(--consent-h, 0px)' }} className={`unlock-bar fixed inset-x-0 z-50 ${show ? '' : 'invisible translate-y-full opacity-0'}`}>
      <a
        href={`#${FORM_ID}`}
        onClick={(e) => {
          trackBehavior('unlock_cta_clicked', { scanId, surface: 'sticky_bar', price: YEARLY_PRICE });
          followToCheckout(e, { from: 'sticky', tracked: true });
        }}
        className="group mx-auto flex max-w-[1180px] items-center justify-between gap-3 px-4 pt-2 md:px-8 md:pt-2.5"
      >
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-[14px] text-ink">{summary}</span>
          <span className="num block text-[13px] text-silver">{PRICE}/yr · cancel anytime</span>
        </span>
        <span className="btn-primary btn-danger min-h-[46px]! w-auto! shrink-0 px-5! text-[15px]! group-hover:bg-[#d91a33] group-active:translate-y-px md:px-7!">{cta}</span>
      </a>
    </div>
  );
}
