import { UnlockBadge, UnlockTap } from '@/components/UnlockTap';
import type { Stake } from './summary';

/** The kinds of exposure that matter most for why they came: a real count, the real sites, and why it matters. Each one opens the checkout. */
export function StakeCards({ scanId, items }: { scanId: string; items: Stake[] }) {
  if (!items.length) return null;
  return (
    <div>
      {items.map((x) => (
        <UnlockTap key={x.kind} scanId={scanId} surface="stakes_card" item={x.kind} className="ev-row group py-5 md:py-7">
          <span className="grid grid-cols-[64px_minmax(0,1fr)] items-start gap-x-3 sm:grid-cols-[104px_minmax(0,1fr)] lg:grid-cols-[104px_minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-baseline lg:gap-x-8">
            <span className={`numeral pt-1.5 text-[58px] sm:text-[76px] lg:pt-0 ${x.kind === 'broker' || x.kind === 'breach' ? 'text-danger' : ''}`}>{x.count}</span>
            <span className="min-w-0">
              <span className="block font-display text-[26px] leading-[1.08] text-ink md:text-[32px]">{x.title}</span>
              <span className="mt-1.5 block truncate text-[15px] leading-snug text-silver">
                {x.sites.length ? `${x.sites.map((d) => d.name).join(', ')}${x.more > 0 ? ` +${x.more}` : ''}` : 'Source sealed'}
              </span>
            </span>
            <span className="mt-1 block text-[15px] leading-snug text-mute max-lg:col-start-2">{x.why}</span>
            <span className="max-lg:hidden"><UnlockBadge /></span>
          </span>
        </UnlockTap>
      ))}
    </div>
  );
}
