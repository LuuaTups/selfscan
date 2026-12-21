'use client';

import { trackBehavior } from '@/lib/analytics-client';
import { FORM_ID, followToCheckout } from '@/lib/unlock';
import { track } from './track';

/**
 * Makes a sealed element tappable: scrolls to the checkout (#checkout-form) with that item named in it
 * ("Unlock Spokeo + 11 more findings"). The tap on one specific item is the highest-intent moment.
 * `row` is the safe metadata of a locked row (source and category), never its content. `item` names it in analytics when it has no label.
 */
export function UnlockTap({ scanId, label, row, surface = 'teaser_card', item, children, className = '', style }: { scanId: string; label?: string; row?: { source: string; category: string }; surface?: 'media_preview' | 'teaser_card' | 'results_header' | 'stakes_card'; item?: string; children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <a
      href={`#${FORM_ID}`}
      onClick={(e) => {
        if (row) track('locked_row_tap', row, scanId);
        trackBehavior('blurred_item_clicked', { scanId, source: row?.source ?? null, category: row?.category ?? null, label: label ?? item ?? null });
        trackBehavior('unlock_cta_clicked', { scanId, surface });
        followToCheckout(e, { label, tracked: true });
      }}
      className={`block w-full text-left ${className}`}
      style={style}
    >
      {children}
    </a>
  );
}

/** The quiet "Unlock" at the right edge of a tappable row. */
export function UnlockBadge() {
  return (
    <span className="shrink-0 whitespace-nowrap text-[14px] font-medium leading-none text-ink underline decoration-line-strong underline-offset-[5px] transition-colors group-hover:decoration-ink">
      Unlock
    </span>
  );
}
