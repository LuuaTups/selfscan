import type { HalfItem, HiddenItem, LockedItem } from '@/lib/view';
import { HiddenRow, LockedLine, LockedRow } from '@/components/Findings';
import { UnlockTap } from '@/components/UnlockTap';
import { mixKinds } from '@/lib/spread';
import type { Kind } from '@/lib/intents';

/** Full rows at the top of the list; the ones after them take one line each, so the checkout stays within reach on a phone. */
const FULL = 6;
/** The one row with a real preview always makes the first screen of the list. */
const PREVIEW_WITHIN = 4;

/** The kinds that matter most for why they came first, one of each in turn, or all of the `lead` kind before the others. */
function prioritise(items: (LockedItem | HalfItem)[], order: Kind[], lead?: Kind) {
  const out = mixKinds(items, (i) => i.kind, order, lead);
  if (lead) return out;
  const at = out.findIndex((i) => 'preview' in i && i.preview);
  if (at >= PREVIEW_WITHIN) out.splice(PREVIEW_WITHIN - 1, 0, ...out.splice(at, 1));
  return out;
}

/** The sealed findings. Rows hold source names and field types only, and the hidden one not even that (see lib/view.ts). */
export function Dossier({
  scanId,
  id,
  items,
  more,
  hidden,
  title,
  sub,
  order,
  lead,
}: {
  scanId: string;
  id: string;
  items: (LockedItem | HalfItem)[];
  /** Sealed results without a row here. */
  more: number;
  hidden: Pick<HiddenItem, 'possible'> | null;
  title: string;
  sub: string;
  order: Kind[];
  lead?: Kind;
}) {
  const all = prioritise(items, order, lead);

  return (
    <section aria-labelledby={id} className="grid gap-x-16 gap-y-7 lg:grid-cols-[1fr_2fr]">
      <div className="lg:sticky lg:top-24 lg:self-start">
        <h2 id={id} className="section-title">{title}</h2>
        <p className="mt-3 max-w-[62ch] text-[15px] leading-relaxed text-mute">{sub}</p>
      </div>
      <div className="min-w-0">
        <div className="border-b border-line">
          {all.map((l, i) => (
            <UnlockTap key={l.id} scanId={scanId} label={l.sourceName} row={{ source: l.sourceName, category: l.category }} className="ev-row group min-w-0">
              {i < FULL ? <LockedRow item={l} n={i + 1} /> : <LockedLine item={l} n={i + 1} />}
            </UnlockTap>
          ))}
        </div>
        {more > 0 && <p className="mt-5 font-display text-[25px] italic leading-none text-silver">and {more} more</p>}
        {hidden && (
          <UnlockTap scanId={scanId} label="the one we didn’t show you" className="ev-hidden group mt-10 py-1.5 md:mt-14">
            <HiddenRow possible={hidden.possible} />
          </UnlockTap>
        )}
      </div>
    </section>
  );
}
