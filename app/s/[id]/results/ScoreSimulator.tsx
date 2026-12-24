import { severity } from '@/lib/scoring';
import type { RemovalPlan } from '@/lib/view';

const TONE = { high: 'text-danger-ink', medium: 'text-warn-ink', low: 'text-ink' } as const; // unpaid: a low score is not an all-clear

/** Only the two scores: the plan's rows name sources, and those stay on the server. */
export type ScorePlan = Pick<RemovalPlan, 'now' | 'after'>;

/**
 * The score today, and what it becomes once the listings are down. Both come from the person's real findings and the real
 * scoring (lib/view.ts → removalPlan). Nothing to tap. No plan, no simulator: a drop is never made up.
 */
export function ScoreSimulator({ plan, nowLabel = 'Today', wide = false, className = '' }: { plan: ScorePlan | null; nowLabel?: string; /** the full measure of the page: the line sits beside the figures on a desktop */ wide?: boolean; className?: string }) {
  if (!plan) return null;
  const figure = 'numeral text-[92px] sm:text-[128px]';
  const label = 'mt-4 block text-[14px] leading-snug text-mute';
  return (
    <div className={`${className} ${wide ? 'lg:grid lg:grid-cols-[1.25fr_1fr] lg:items-center lg:gap-x-16' : ''}`}>
      <p className="sr-only">
        Your score is {plan.now} today and would be {plan.after} after the removals.
      </p>
      <div className="flex max-w-[620px] items-start gap-5 sm:gap-9" aria-hidden>
        <span className="shrink-0">
          <span className={`${figure} ${plan.now >= 60 ? 'text-danger' : TONE[severity(plan.now)]}`}>{plan.now}</span>
          <span className={label}>{nowLabel}</span>
        </span>
        {/* A drawn arrow: the shaft takes whatever room there is, the head keeps its shape. */}
        <span className="relative mt-[38px] block h-px min-w-8 flex-1 bg-mute sm:mt-[52px]">
          <svg viewBox="0 0 10 16" fill="none" stroke="currentColor" strokeWidth="1" className="absolute -right-px -top-[7.5px] h-4 w-2.5 text-mute"><path d="m1 1 8 7-8 7" /></svg>
        </span>
        <span className="shrink-0">
          <span className={`${figure} text-positive`}>{plan.after}</span>
          <span className={label}>After</span>
        </span>
      </div>
      <p className={`mt-4 leading-snug text-silver ${wide ? 'text-[16px] lg:mt-0 lg:font-display lg:text-[30px] lg:leading-[1.1]' : 'text-[16px]'}`}>That&apos;s what taking the listings down does.</p>
    </div>
  );
}
