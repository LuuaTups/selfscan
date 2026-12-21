import { CATEGORY_LABEL, type Category, type Finding } from '@/lib/search/types';
import type { HalfItem, LockedItem } from '@/lib/view';
import { isBreach, isCoverage } from '@/lib/scoring';
import { Favicon } from './ui';
import { IconClock, IconImage, IconLock, IconNews, IconTag, IconUser } from './icons';

const ICON: Record<Category, (p: { size?: number }) => React.ReactNode> = { social: IconUser, mention: IconNews, photo: IconImage, old_account: IconClock, broker: IconTag };
/** Crimson is for data brokers only; every other public trail is amber. */
const tint = (c: Category) => (c === 'broker' ? 'text-danger-ink' : 'text-warn-ink');
const singular = (c: Category) => CATEGORY_LABEL[c].replace(/s$/, '');

/** Real counts per category, in one quiet row. */
export function CategoryChips({ counts }: { counts: Record<Category, number> }) {
  const order: Category[] = ['broker', 'old_account', 'photo', 'mention', 'social'];
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2">
      {order
        .filter((c) => counts[c] > 0)
        .map((c) => (
          <span key={c} className="flex items-center gap-1.5 text-[13.5px] text-mute">
            <span className={tint(c)}>{ICON[c]({ size: 15 })}</span>
            <b className="font-medium tabular-nums text-ink">{counts[c]}</b> {(counts[c] === 1 ? singular(c) : CATEGORY_LABEL[c]).toLowerCase()}
          </span>
        ))}
    </div>
  );
}

const Tag = ({ f }: { f: Finding }) => (
  <span className="ml-auto shrink-0 text-[12.5px] text-mute">{isCoverage(f) ? 'Not matched, check it' : isBreach(f) ? 'Data breach' : f.confidence === 'possible' ? 'Possible match' : singular(f.category)}</span>
);

/** showLink: plain outbound source link (paid or free reports). children: extra actions inside the card. */
export function FindingCard({ f, className = '', style, showLink = false, children }: { f: Finding; className?: string; style?: React.CSSProperties; showLink?: boolean; children?: React.ReactNode }) {
  return (
    <div className={`card p-4 sm:p-5 ${className}`} style={style}>
      <div className="flex items-center gap-2 text-sm text-mute">
        <Favicon domain={f.sourceDomain} size={18} />
        <span className="truncate">{f.sourceName}</span>
        <Tag f={f} />
      </div>
      <p className="mt-2.5 text-[17px] font-medium leading-snug tracking-tight [overflow-wrap:anywhere]">{f.title}</p>
      {f.snippet && <p className="mt-1 text-[14px] leading-relaxed text-mute [overflow-wrap:anywhere]">{f.snippet}</p>}
      {showLink && f.url && (
        <a href={f.url} target="_blank" rel="noopener noreferrer nofollow" className="link mt-2 inline-block py-1 text-sm">
          {isCoverage(f) ? 'Search yourself there ↗' : isBreach(f) ? 'Check it on XposedOrNot ↗' : 'View source ↗'}
        </a>
      )}
      {children}
    </div>
  );
}

/** What sits behind the seal, from the site and category alone (never from the finding itself), so it is true of any such page. */
const TEASE: Record<Category, string> = {
  broker: 'A people-search file that matches you',
  old_account: 'An account you may have forgotten, still open',
  photo: 'Photos that trace back to you',
  mention: 'A page that mentions you',
  social: 'A public profile tied to you',
};
/** The same for a match on a variant of their username or name: says what matched, never that the page is theirs. */
const TEASE_POSSIBLE: Record<Category, string> = {
  broker: 'A people-search file under a matching name',
  old_account: 'An account under a matching username or name, still open',
  photo: 'Photos indexed under a matching username or name',
  mention: 'A page that carries a matching username or name',
  social: 'A public profile under a matching username or name',
};
const TEASE_BY_DOMAIN: Record<string, string> = {
  'web.archive.org': 'A saved copy of a page, even if the original is gone',
  'reddit.com': 'A username with its posts and comments',
  'myspace.com': 'A profile from another era, still open',
  'gravatar.com': 'A profile photo tied to an old email',
  'venmo.com': 'A payment profile anyone can open',
  'strava.com': 'Public activity, sometimes with places',
  'pinterest.com': 'Boards anyone can scroll through',
  'flickr.com': 'A photo page linked to you',
};

/** Different-looking bars per item, derived from its id (only the size varies, nothing is encoded in it). */
function barWidth(seed: string, i: number) {
  let h = 7 + i * 13;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return 34 + (h % 48);
}

/** What kind of page it is, in plain words next to the name. Crimson for leaks and people-search listings only. */
const Trace = ({ item }: { item: LockedItem }) => (
  <span className="text-[13.5px] leading-snug text-mute">
    <span className={!item.coverage && (item.badge === 'Breach exposure' || item.badge === 'Broker index') ? 'text-danger-ink' : ''}>{item.badge}</span>
    {item.possible && ', possible match'}
  </span>
);

const RowLock = () => <IconLock size={15} className="mt-1 shrink-0 text-mute transition-colors group-hover:text-ink" />;

function tease(item: LockedItem) {
  if (item.kind === 'breach') return item.exposes.fields.includes('password') ? 'Your email is in this leak, and it included passwords' : 'Your email is in this leak';
  if (item.possible) return TEASE_POSSIBLE[item.category];
  return TEASE_BY_DOMAIN[item.sourceDomain] ?? TEASE[item.category];
}

/** The same row in one line, for the ones further down the list. */
export function LockedLine({ item, n }: { item: LockedItem; n: number }) {
  return (
    <span className="flex min-h-14 items-center gap-3.5 py-3 sm:gap-5">
      <Favicon domain={item.sourceDomain} size={20} />
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2.5">
        <span className="truncate text-[17px] font-medium leading-snug text-ink">{item.sourceName}</span>
        <Trace item={item} />
      </span>
      <span className="redact h-2.5! shrink-0 max-[359px]:hidden" style={{ width: `${barWidth(item.id, 5)}px` }} aria-hidden />
      <IconLock size={15} className="shrink-0 text-mute transition-colors group-hover:text-ink" />
      <span className="sr-only">Record {n}, sealed. Tap to go to checkout.</span>
    </span>
  );
}

/** The most surprising result still sealed. It says that it exists and nothing else: no source, no kind, no words from it. */
export function HiddenRow({ possible }: { possible: boolean }) {
  return (
    <span className="flex items-start gap-4">
      <span className="min-w-0 flex-1">
        <span className="block font-display text-[31px] leading-[1.05] text-ink sm:text-[40px]">The one we didn&apos;t show you</span>
        <span className="mt-4 flex gap-2" aria-hidden>
          <span className="redact h-3.5!" style={{ width: '46%' }} />
          <span className="redact h-3.5!" style={{ width: '27%' }} />
        </span>
        <span className="mt-4 block max-w-[56ch] text-[15px] leading-relaxed text-mute">
          Of the results we haven&apos;t named, this ranked as the most surprising.{possible && ' It is a possible match.'} Its source opens with your report.
        </span>
      </span>
      <IconLock size={17} className="mt-2.5 shrink-0 text-mute transition-colors group-hover:text-ink" />
    </span>
  );
}

/**
 * One sealed row: the real source, what kind of page it is and the kinds of fields such a page shows.
 * The title is a solid bar. The real text is never sent to the browser, and nothing is made up in its place.
 */
export function LockedRow({ item, n }: { item: LockedItem | HalfItem; n: number }) {
  const preview = 'preview' in item ? item.preview : null;
  const fields = item.exposes.fields.map((f) => (f === 'address' ? 'address history' : f)).join(', ');
  return (
    <div className="flex items-start gap-3.5 py-4.5 sm:gap-5 sm:py-5.5">
      <span className="mt-0.5 flex shrink-0"><Favicon domain={item.sourceDomain} size={20} /></span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2.5">
          <span className="max-w-full truncate text-[17px] font-medium leading-snug text-ink">{item.sourceName}</span>
          <Trace item={item} />
        </p>
        {/* The page's own title: its first words when they are safe to show, then bars. */}
        <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[15px] leading-snug text-ink">
          {preview && <span>{preview}</span>}
          <span className="redact h-3!" style={{ width: preview ? `${Math.min(14, Math.max(6, item.len - preview.length))}ch` : `${barWidth(item.id, 7) * 0.62}%` }} role="img" aria-label="sealed" />
          <span className="redact h-3!" style={{ width: `${barWidth(item.id, 3) * 0.3}%` }} aria-hidden />
        </p>
        {/* Listings aren't opened by the scan, so their fields are what such a site usually lists. */}
        <p className="mt-2.5 max-w-[62ch] text-[15px] leading-snug text-silver">
          {tease(item)}.
          {item.kind !== 'breach' && (
            <span className="text-mute">
              {' '}
              {item.exposes.usually ? 'Usually shows' : 'Shows'} {fields}.
            </span>
          )}
        </p>
        <span className="sr-only">Record {n}, sealed. Tap to go to checkout.</span>
      </div>
      <RowLock />
    </div>
  );
}
