/**
 * The landing hero: one centred column (headline, one line, the form, what a scan covers) on the bare canvas.
 * Tall enough that whatever follows starts below the fold, so nothing competes with the form.
 */
export function HeroStage({ children }: { children: React.ReactNode }) {
  return (
    <section className="flex min-h-[640px] flex-col items-center justify-center pb-16 pt-14 text-center max-sm:min-h-0 max-sm:justify-start md:min-h-[min(calc(100vh-52px),820px)] md:pb-24">
      {children}
    </section>
  );
}
