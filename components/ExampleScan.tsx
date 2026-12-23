/**
 * A small illustration under the hero form of what a scan turns up. Every row is a kind of finding the free scan really looks for:
 *   old profiles  — accounts under the email's username (lib/search/direct.ts: GitHub, WordPress.com, Stack Overflow; the
 *                   'social' and 'old' source groups in lib/search/web.ts)
 *   data breaches — the XposedOrNot breach check on the address (lib/search/signals.ts, breachFindings)
 *   profile photo — the public Gravatar photo filed under the address (lib/search/signals.ts, gravatarFinding)
 * Not anyone's real result: it says so on the card.
 */
const ROWS = [
  ['3', 'old profiles under your username'],
  ['2', 'data breaches with your email in them'],
  ['1', 'public profile photo tied to your email'],
] as const;

export function ExampleScan() {
  return (
    <figure aria-label="Example scan, an illustration" className="mt-5 w-full max-w-[660px] rounded-[5px] border border-line bg-surface px-4 py-3">
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-mute">Example scan</span>
        <span className="text-[12px] text-mute">Illustration, not your data</span>
      </figcaption>
      <ul className="mt-2 grid gap-1.5">
        {ROWS.map(([n, what]) => (
          <li key={what} className="flex items-baseline gap-3 text-[14px] leading-snug">
            <span className="w-4 shrink-0 text-right font-mono text-ink">{n}</span>
            <span className="text-silver">{what}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[12px] text-mute">Yours takes about 30 seconds.</p>
    </figure>
  );
}
