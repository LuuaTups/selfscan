import { IconPlus } from './icons';

/** Accordion built on <details>: works without JavaScript and the answers stay in the HTML for search engines. */
export function Faq({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <div className="divide-y divide-line border-y border-line">
      {items.map(([q, a]) => (
        <details key={q} className="group">
          <summary className="flex min-h-14 cursor-pointer items-center gap-4 py-3.5 text-[16px] font-medium leading-snug hover:text-white">
            <span className="flex-1">{q}</span>
            <IconPlus size={18} className="shrink-0 text-mute transition-transform duration-200 group-open:rotate-45" />
          </summary>
          <div className="max-w-[62ch] pb-5 pr-8 text-[15px] leading-relaxed text-mute">{a}</div>
        </details>
      ))}
    </div>
  );
}
