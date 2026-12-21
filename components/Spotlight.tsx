/**
 * One cool overhead light for the top of a page: a hairline source right under the header, a silver core and a wide cobalt haze.
 * Goes first inside a `relative isolate` parent. Full width, but <body> clips the x axis, so it never adds a scrollbar.
 */
export const Spotlight = ({ className = 'top-0 h-[640px]' }: { className?: string }) => (
  <div className={`full-bleed pointer-events-none -z-10 overflow-hidden ${className}`} aria-hidden>
    <div className="spotlight absolute inset-0" />
  </div>
);
