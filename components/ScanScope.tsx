import type { Scope } from '@/lib/intents';

const SCOPE: Record<Scope, [string, string]> = {
  photos: ['Cached photos', 'Old avatars, indexed images'],
  accounts: ['Forgotten accounts', 'Legacy profiles, handles'],
  records: ['Public records', 'Directories, threads, news'],
};

/** What one scan covers: one quiet line of three under the form, what the ad was about first. */
export function ScanScope({ order = ['photos', 'accounts', 'records'] }: { order?: Scope[] }) {
  return (
    <ul aria-label="What the scan covers" className="mt-14 grid w-full max-w-[780px] grid-cols-3 gap-x-4 border-t border-line pt-5 text-left sm:gap-x-10 md:mt-20">
      {order.map((key) => (
        <li key={key} className="min-w-0">
          <h2 className="text-[13px] font-medium leading-tight tracking-tight text-ink sm:text-[14px]">{SCOPE[key][0]}</h2>
          <p className="mt-1.5 text-[12px] leading-snug text-mute sm:text-[13px]">{SCOPE[key][1]}</p>
        </li>
      ))}
    </ul>
  );
}
