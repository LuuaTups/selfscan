'use client';

import { useState } from 'react';
import type { HalfItem, LockedItem } from '@/lib/view';
import { LockedRow } from '@/components/Findings';
import { UnlockTap } from '@/components/UnlockTap';
import { track } from '@/components/track';
import { spreadSites } from '@/lib/spread';
import type { Kind } from '@/lib/intents';

/** Rows before "Show more": a phone gets 4, so the checkout stays within reach; two or three columns get full rows. */
const CAP_PHONE = 4;
const CAP_WIDE = 6;

/**
 * One of each kind in turn, the kinds that matter most for why they came first (`order`), different
 * sites before repeats within each, so the first rows all tease something else. The one row with a real preview always makes the first 4.
 */
function prioritise(items: (LockedItem | HalfItem)[], order: Kind[]) {
  const kinds = [...new Set([...order, ...items.map((i) => i.kind)])];
  const queues = kinds.map((k) => spreadSites(items.filter((i) => i.kind === k)));
  const out = Array.from({ length: Math.max(0, ...queues.map((q) => q.length)) }, (_, n) => queues.flatMap((q) => q.slice(n, n + 1))).flat();
  const at = out.findIndex((i) => 'preview' in i && i.preview);
  if (at >= CAP_PHONE) out.splice(CAP_PHONE - 1, 0, ...out.splice(at, 1));
  return out;
}

/** The sealed findings. Rows hold source names and field types only (see lib/view.ts). */
export function Dossier({ scanId, id, items, title, sub, order }: { scanId: string; id: string; items: (LockedItem | HalfItem)[]; title: string; sub: string; order: Kind[] }) {
  const [expanded, setExpanded] = useState(false);
  const all = prioritise(items, order);
  const rows = expanded ? all : all.slice(0, CAP_WIDE);
  const morePhone = expanded ? 0 : Math.max(0, all.length - CAP_PHONE);
  const moreWide = expanded ? 0 : Math.max(0, all.length - CAP_WIDE);

  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="section-title">{title}</h2>
      <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-mute">{sub}</p>
      <div className={`mt-6 grid gap-x-8 md:grid-cols-2 lg:grid-cols-3 ${moreWide ? 'fade-rows' : ''}`}>
        {rows.map((l, i) => (
          <UnlockTap
            key={l.id}
            scanId={scanId}
            label={l.sourceName}
            row={{ source: l.sourceName, category: l.category }}
            className={`ev-card group ${l.coverage ? '' : l.kind === 'breach' || l.kind === 'broker' ? 'ev-card-hot' : ''} ${!expanded && i >= CAP_PHONE ? 'max-md:hidden' : ''}`}
          >
            <LockedRow item={l} n={i + 1} />
          </UnlockTap>
        ))}
      </div>
      {morePhone > 0 && (
        <button
          type="button"
          onClick={() => {
            setExpanded(true);
            track('dossier_expand', { total: all.length }, scanId);
          }}
          className={`btn-ghost mt-4 ${moreWide ? '' : 'md:hidden'}`}
        >
          <span className="md:hidden">Show {morePhone} more finding{morePhone === 1 ? '' : 's'}</span>
          <span className="max-md:hidden">Show {moreWide} more finding{moreWide === 1 ? '' : 's'}</span>
        </button>
      )}
    </section>
  );
}
