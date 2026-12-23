import { IconPlus } from './icons';

/** Accordion built on <details>: works without JavaScript and the answers stay in the HTML for search engines. */
export function Faq({ items, compact = false }: { items: [string, React.ReactNode][]; /** Shorter rows, for a few questions placed next to a button. */ compact?: boolean }) {
  return (
    <div className="divide-y divide-line border-y border-line">
      {items.map(([q, a]) => (
        <details key={q} className="group">
          <summary className={`flex cursor-pointer items-center gap-4 font-medium leading-snug hover:text-white ${compact ? 'min-h-12 py-2.5 text-[15px]' : 'min-h-14 py-3.5 text-[16px]'}`}>
            <span className="flex-1">{q}</span>
            <IconPlus size={compact ? 16 : 18} className="shrink-0 text-mute transition-transform duration-200 group-open:rotate-45" />
          </summary>
          <div className={`max-w-[62ch] pr-8 leading-relaxed text-mute ${compact ? 'pb-4 text-[14px]' : 'pb-5 text-[15px]'}`}>{a}</div>
        </details>
      ))}
    </div>
  );
}
