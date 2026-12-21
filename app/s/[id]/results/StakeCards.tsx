import { UnlockTap } from '@/components/UnlockTap';
import type { Stake } from './summary';

/** The kinds of exposure that matter most for why they came: a real count, the real sites, and why it matters. Each one opens the checkout. */
export function StakeCards({ scanId, items }: { scanId: string; items: Stake[] }) {
  if (!items.length) return null;
  return (
    <div className={`grid grid-cols-1 gap-x-8 ${items.length === 3 ? 'md:grid-cols-3' : items.length === 2 ? 'md:grid-cols-2' : ''}`}>
      {items.map((x) => (
        <UnlockTap key={x.kind} scanId={scanId} surface="stakes_card" item={x.kind} className={`ev-card pb-7 pt-5 ${x.kind === 'broker' || x.kind === 'breach' ? 'ev-card-hot' : ''}`}>
          <span className="flex items-end gap-4 md:block">
            <span className="figure text-ink">{x.count}</span>
            <span className="block text-[18px] font-medium leading-tight tracking-tight text-ink md:mt-4">{x.title}</span>
          </span>
          <span className="mt-3 block truncate text-[14px] leading-snug text-ink">
            {x.sites.length ? `${x.sites.map((d) => d.name).join(', ')}${x.more > 0 ? ` +${x.more}` : ''}` : 'Source sealed'}
          </span>
          <span className="mt-1 block text-[14px] leading-snug text-mute">{x.why}</span>
        </UnlockTap>
      ))}
    </div>
  );
}
