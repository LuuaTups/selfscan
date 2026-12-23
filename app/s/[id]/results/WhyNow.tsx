import Link from 'next/link';

/**
 * Three plain reasons, right above the payment form. Each one is something the paid report really does:
 * 1. lib/scanjob.ts → deepScan: every source again at the deep setting (lib/search/web.ts, Wayback Machine included), capped at 45 s.
 * 2. lib/fixes.ts → fixFor: steps for every finding, and an opt-out page for every people-search site searched.
 * 3. app/cancel: cancelling is by request, done by hand. Never promise an automatic cancel or refund here.
 */
export function WhyNow({ className = '' }: { className?: string }) {
  return (
    <section aria-labelledby="why-now-title" className={`border-t border-line pt-4 ${className}`}>
      <h3 id="why-now-title" className="text-[14px] font-medium leading-snug text-ink">Why open the full report now?</h3>
      <ol className="mt-2.5 grid gap-2 text-[14px] leading-[1.4] text-silver">
        <li className="flex gap-2.5">
          <span aria-hidden className="num w-3 shrink-0 text-mute">1</span>
          <span className="min-w-0">A deeper search of every source, Wayback Machine included, takes about a minute.</span>
        </li>
        <li className="flex gap-2.5">
          <span aria-hidden className="num w-3 shrink-0 text-mute">2</span>
          <span className="min-w-0">Removal steps for every finding, and the opt-out link for people-search sites.</span>
        </li>
        <li className="flex gap-2.5">
          <span aria-hidden className="num w-3 shrink-0 text-mute">3</span>
          <span className="min-w-0">
            You can cancel by request at any time on the <Link href="/cancel" className="link">cancel page</Link>.
          </span>
        </li>
      </ol>
    </section>
  );
}
