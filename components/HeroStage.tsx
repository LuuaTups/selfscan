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
    // Phone (390×844): headline, line, email field and button all sit high on the first screen.
    <section className="relative isolate pb-14 pt-6 sm:pt-16 md:pb-20 lg:pt-20">
      <div className="grain" aria-hidden />
      <h1 className={`display ${long ? 'display-hero-long max-w-[21ch] max-sm:text-[37px]' : 'display-hero max-w-[17ch] max-sm:text-[44px]'} max-sm:leading-[1.02]`}>
        <Accent>{title}</Accent>
      </h1>
      <div className="mt-4 grid gap-x-14 gap-y-5 sm:mt-6 sm:gap-y-7 md:mt-10 lg:mt-14 lg:grid-cols-[1fr_1.45fr]">
        <p className="max-w-[36ch] text-pretty text-[16px] leading-[1.45] text-silver sm:text-[17px] sm:leading-[1.5] md:text-[19px]">{sub}</p>
        {form}
      </div>
      {children}
    </section>
  );
}
