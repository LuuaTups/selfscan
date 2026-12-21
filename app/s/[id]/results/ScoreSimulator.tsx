import { severity } from '@/lib/scoring';
import type { RemovalPlan } from '@/lib/view';

const TONE = { high: 'text-danger-ink', medium: 'text-warn-ink', low: 'text-positive-ink' } as const;

/** Only the two scores: the plan's rows name sources, and those stay on the server. */
export type ScorePlan = Pick<RemovalPlan, 'now' | 'after'>;

/**
 * The score today, and what it becomes once the listings are down. Both come from the person's real findings and the real
 * scoring (lib/view.ts → removalPlan). Nothing to tap. No plan, no simulator: a drop is never made up.
 */
export function ScoreSimulator({ plan, nowLabel = 'Today', className = '' }: { plan: ScorePlan | null; nowLabel?: string; className?: string }) {
  if (!plan) return null;
  const figure = 'num block text-[52px] font-semibold leading-none tracking-tighter sm:text-[68px]';
  const label = 'mt-2 block text-[13px] leading-snug text-mute';
  return (
    <div className={className}>
      <p className="sr-only">
        Your score is {plan.now} today and would be {plan.after} after the removals.
      </p>
      <div className="flex items-start gap-4 sm:gap-7" aria-hidden>
        <span>
          <span className={`${figure} ${TONE[severity(plan.now)]}`}>{plan.now}</span>
          <span className={label}>{nowLabel}</span>
        </span>
        <svg viewBox="0 0 48 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mt-[13px] h-[26px] w-[52px] shrink-0 text-silver sm:mt-[17px] sm:h-[34px] sm:w-[68px]">
          <path d="M2 12h43M36 3l9 9-9 9" />
        </svg>
        <span>
          <span className={`${figure} text-positive`}>{plan.after}</span>
          <span className={label}>After</span>
        </span>
      </div>
      <p className="mt-3 text-[15px] font-medium leading-snug text-silver">That&apos;s what taking the listings down does.</p>
    </div>
  );
}
