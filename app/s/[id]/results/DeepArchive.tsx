import { UnlockBadge, UnlockTap } from '@/components/UnlockTap';
import { IconLock } from '@/components/icons';

/**
 * What the paid deep scan (lib/scanjob.ts → deepScan) searches, none of it run yet. Every row is a real area, never a result:
 * the blurred bars are plain shapes, not anybody's data. Each row leads to the same checkout as the button above it.
 */
const AREAS = [
  { key: 'photos', name: 'Old photos & image hosts' },
  { key: 'wayback', name: 'Archived posts', note: 'Wayback Machine copies' },
  { key: 'forums', name: 'Old forum posts & pastes' },
  { key: 'profiles', name: 'Public profiles & usernames' },
  { key: 'mentions', name: 'People-search & news mentions' },
] as const;

/** Bar widths per row (percent), fixed so the server and the browser draw the same shapes. */
const BARS = [[72, 46], [58, 80], [84, 38], [50, 66], [64, 54]];

export function DeepArchive({ scanId, found, sources, brokers, className = '' }: { scanId: string; found: number; sources: number; brokers: number; className?: string }) {
  const facts = [found ? `${found} result${found === 1 ? '' : 's'} on the first pass` : '', sources ? `${sources} sources searched so far` : '', brokers ? `${brokers} broker${brokers === 1 ? '' : 's'} to check` : ''].filter(Boolean);
  return (
    <section aria-labelledby="deep-title" className={className}>
      <p className="flex items-center gap-2 text-[12.5px] uppercase tracking-[0.14em] text-danger-ink">
        <IconLock size={13} />
        <span>Locked · deep archive sweep</span>
      </p>
      <h2 id="deep-title" className="mt-3 font-display text-[28px] leading-[1.08] md:text-[36px]">
        <span className="num">{AREAS.length}</span> deep-archive areas locked
      </h2>
      <p className="mt-2 text-[15px] leading-snug text-mute">
        {found ? 'The surface pass is only the start. ' : ''}The places old traces of you would sit. Not checked yet: it runs the moment you unlock.
      </p>
      {facts.length > 0 && <p className="num mt-2 text-[13px] leading-snug text-silver">{facts.join(' · ')}</p>}

      <ul className="mt-5 border-b border-line">
        {AREAS.map((a, i) => (
          <li key={a.key}>
            <UnlockTap scanId={scanId} label="Deep Archive & Image Sweep" row={{ source: 'archive', category: a.key }} surface="media_preview" item={`deep_${a.key}`} className="ev-row group py-3.5">
              <span className="flex min-h-[44px] items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-full border border-line-strong text-silver transition-colors group-hover:text-ink" aria-hidden>
                  <IconLock size={15} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] leading-snug text-ink">
                    {a.name}
                    {'note' in a && <span className="text-mute max-[379px]:hidden"> · {a.note}</span>}
                  </span>
                  {/* Abstract shapes under a blur: a hint of something behind the lock, never a fake finding */}
                  <span className="mt-1.5 flex flex-col gap-1 blur-[3px] select-none" aria-hidden>
                    <span className="h-2 rounded-full bg-surface-3" style={{ width: `${BARS[i][0]}%` }} />
                    <span className="h-2 rounded-full bg-surface-2" style={{ width: `${BARS[i][1]}%` }} />
                  </span>
                  <span className="mt-1.5 block text-[12.5px] leading-snug text-mute">Not checked yet · runs the moment you unlock</span>
                </span>
                <UnlockBadge />
              </span>
            </UnlockTap>
          </li>
        ))}
      </ul>
    </section>
  );
}
