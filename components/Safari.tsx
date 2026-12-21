/** Parts of a dark macOS Safari window, shared by the hero and the perspective switcher. Drawn, not interactive. */
const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export function SafariBar({ url, className = '' }: { url: string; className?: string }) {
  return (
    <div className={`flex h-12 items-center gap-3 px-4 ${className}`} aria-hidden>
      <span className="flex shrink-0 gap-2">
        {[0, 1, 2].map((c) => (
          <span key={c} className="h-2.5 w-2.5 rounded-full border border-line-strong" />
        ))}
      </span>
      <span className="ml-1 hidden shrink-0 items-center gap-3 text-mute sm:flex">
        <svg width="15" height="15" viewBox="0 0 24 24" {...stroke}><path d="m15 5-7 7 7 7" /></svg>
        <svg width="15" height="15" viewBox="0 0 24 24" {...stroke} opacity=".4"><path d="m9 5 7 7-7 7" /></svg>
      </span>
      <span className="mx-auto flex h-[30px] min-w-0 max-w-[340px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-line bg-bg px-3 text-[12.5px] text-silver">
        <svg width="11" height="11" viewBox="0 0 24 24" className="shrink-0 text-mute" fill="currentColor"><path d="M7 10V7a5 5 0 0 1 10 0v3h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h1Zm2 0h6V7a3 3 0 0 0-6 0v3Z" /></svg>
        <span className="truncate">{url}</span>
      </span>
      <span className="hidden shrink-0 items-center gap-3.5 text-mute sm:flex">
        <svg width="15" height="15" viewBox="0 0 24 24" {...stroke}><path d="M12 15V3M8 6.5 12 3l4 3.5M7 10H5v11h14V10h-2" /></svg>
        <svg width="15" height="15" viewBox="0 0 24 24" {...stroke}><path d="M12 5v14M5 12h14" /></svg>
      </span>
    </div>
  );
}
