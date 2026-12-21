import { Favicon } from '@/components/ui';
import { UnlockTap } from '@/components/UnlockTap';
import type { LockedItem } from '@/lib/view';

/** People-search sites nothing was matched on. No sealed bars here: there is no hidden record behind these, only a site to check. */
export function Directories({ scanId, items }: { scanId: string; items: LockedItem[] }) {
  return (
    <section aria-labelledby="directories-title">
      <h2 id="directories-title" className="section-title">
        {items.length} people-search site{items.length === 1 ? '' : 's'} to rule out
      </h2>
      <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-mute">
        They publish consumer records, mostly from the US, until someone opts out. We haven’t matched a listing to you. Your report has the search page, the opt-out link and the steps for each.
      </p>
      <div className="mt-7 grid gap-x-12 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((x) => (
          <UnlockTap key={x.id} scanId={scanId} label={x.sourceName} row={{ source: x.sourceName, category: 'directory' }} className="ev-row group py-3.5">
            <span className="flex items-center gap-3">
              <Favicon domain={x.sourceDomain} size={20} />
              <span className="min-w-0 flex-1 truncate text-[16px] font-medium text-ink">{x.sourceName}</span>
              <span className="shrink-0 text-[13.5px] text-mute">To check</span>
            </span>
          </UnlockTap>
        ))}
      </div>
    </section>
  );
}
