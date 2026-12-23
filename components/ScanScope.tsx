import type { Scope } from '@/lib/intents';

const SCOPE: Record<Scope, [string, string]> = {
  photos: ['Cached photos', 'Old avatars, indexed images'],
  accounts: ['Forgotten accounts', 'Legacy profiles, handles'],
  records: ['Listings & mentions', 'People-search sites, threads, news'],
};

/** What one scan covers: a three-line ledger under the form, what the ad was about first. */
export function ScanScope({ order = ['photos', 'accounts', 'records'] }: { order?: Scope[] }) {
  return (
    <ul aria-label="What the scan covers" className="mt-11 border-b border-line md:mt-16">
      {order.map((key) => (
        <li key={key} className="grid grid-cols-[1fr_1.15fr] items-baseline gap-x-4 border-t border-line py-3 lg:grid-cols-[1fr_1.45fr] lg:gap-x-14 lg:py-3.5">
          <h2 className="font-display text-[20px] leading-tight text-ink sm:text-[23px]">{SCOPE[key][0]}</h2>
          <p className="text-[14px] leading-snug text-mute sm:text-[15px]">{SCOPE[key][1]}</p>
        </li>
      ))}
    </ul>
  );
}
