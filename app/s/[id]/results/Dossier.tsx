import type { HalfItem, HiddenItem, LockedItem } from '@/lib/view';
import { HiddenRow, LockedLine, LockedRow } from '@/components/Findings';
import { UnlockTap } from '@/components/UnlockTap';
import { mixKinds } from '@/lib/spread';
import type { Kind } from '@/lib/intents';

/** Full evidence cards at the top of the list; the rows after them take one line each, so the checkout stays within reach on a phone. */
const CARDS = 6;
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

const hot = (l: LockedItem) => (!l.coverage && (l.kind === 'breach' || l.kind === 'broker') ? 'ev-card-hot' : '');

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
  const cards = all.slice(0, CARDS);
  const lines = all.slice(CARDS);

  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="section-title">{title}</h2>
      <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-mute">{sub}</p>
      <div className="mt-6 grid gap-x-8 md:grid-cols-2 lg:grid-cols-3">
        {cards.map((l, i) => (
          <UnlockTap key={l.id} scanId={scanId} label={l.sourceName} row={{ source: l.sourceName, category: l.category }} className={`ev-card group min-w-0 ${hot(l)}`}>
            <LockedRow item={l} n={i + 1} />
          </UnlockTap>
        ))}
      </div>
      {lines.length > 0 && (
        <div className="grid gap-x-8 md:grid-cols-2 lg:grid-cols-3">
          {lines.map((l, i) => (
            <UnlockTap key={l.id} scanId={scanId} label={l.sourceName} row={{ source: l.sourceName, category: l.category }} className={`ev-card group min-w-0 ${hot(l)}`}>
              <LockedLine item={l} n={CARDS + i + 1} />
            </UnlockTap>
          ))}
        </div>
      )}
      {more > 0 && <p className="border-t border-line-strong pt-4 text-[17px] font-medium tracking-tight text-silver">and {more} more</p>}
      {hidden && (
        <UnlockTap scanId={scanId} label="the one we didn’t show you" className="group mt-5 rounded-2xl border border-line-strong bg-surface transition-colors hover:border-ink">
          <HiddenRow possible={hidden.possible} />
        </UnlockTap>
      )}
    </section>
  );
}
