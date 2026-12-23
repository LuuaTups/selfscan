import { preload } from 'react-dom';
import { Accent } from './Accent';

/**
 * The landing hero, set like the opening page of a file: the headline across the full measure, then the line and the form
 * side by side on the same columns as the scope ledger under them. Film grain, no glow.
 */
export function HeroStage({ title, sub, form, children }: { title: string; sub: string; form: React.ReactNode; /** the ledger */ children?: React.ReactNode }) {
  // The grain tile (app/globals.css → .grain, 7 KB) is the largest thing painted here: fetch it with the page, not after the CSS.
  preload('/grain.png', { as: 'image', fetchPriority: 'high' });
  const long = title.length > 56;
  return (
    <section className="relative isolate pb-14 pt-10 sm:pt-16 md:pb-20 lg:pt-20">
      <div className="grain" aria-hidden />
      <h1 className={`display ${long ? 'display-hero-long max-w-[21ch]' : 'display-hero max-w-[17ch]'}`}>
        <Accent>{title}</Accent>
      </h1>
      <div className="mt-6 grid gap-x-14 gap-y-7 md:mt-10 lg:mt-14 lg:grid-cols-[1fr_1.45fr]">
        <p className="max-w-[36ch] text-pretty text-[17px] leading-[1.5] text-silver md:text-[19px]">{sub}</p>
        {form}
      </div>
      {children}
    </section>
  );
}
