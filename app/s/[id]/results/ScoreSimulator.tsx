'use client';

import { Favicon } from '@/components/ui';
import { IconCheck } from '@/components/icons';
import { severity } from '@/lib/scoring';
import { openCheckout } from '@/lib/unlock';
import type { Category } from '@/lib/search/types';
import type { PlanItem } from '@/lib/view';
import { useRemovalPlan } from './RemovalPlan';

const KIND: Record<Category, string> = { broker: 'Public record', old_account: 'Old account', photo: 'Photos', mention: 'Mention', social: 'Profile' };
const JOB: Record<Category, string> = { broker: 'opt out', old_account: 'clean up', photo: 'take down', mention: 'ask for removal', social: 'lock down' };
const NOW = { high: ['text-danger-ink', 'bg-danger'], medium: ['text-warn-ink', 'bg-warn-ink'], low: ['text-positive-ink', 'bg-positive'] } as const;

/**
 * "What happens if you wipe the wildest hits?": tick the findings to go and watch the projected score. Every number is computed from the
 * person's real findings with the real scoring (lib/view.ts → removalPlan). The choice carries into the checkout.
 */
export function ScoreSimulator() {
  const p = useRemovalPlan();
  if (!p) return null;
  const { plan, after, count, minutes } = p;
  const [nowText, nowFill] = NOW[severity(plan.now)];
  const drop = plan.now - after;
  // The plan covers every result (see removalPlan), so the group row holds profiles, photos and mentions too.
  const wholeFootprint = plan.items.reduce((a, i) => a + i.weight, 0) === plan.total;
  const time = minutes < 90 ? `${minutes} min` : `${Math.round(minutes / 60)} hours`;

  const bar = (label: string, value: number, fill: string) => (
    <div className="grid grid-cols-[44px_1fr] items-center gap-3">
      <span className="num text-[12px] text-mute">{label}</span>
      <div className="h-2.5 overflow-hidden rounded-full bg-surface-3">
        <div className={`h-full rounded-full transition-[width] duration-500 ease-out ${fill}`} style={{ width: `${value}%` }} />
      </div>
    </div>
  );

  const row = (i: PlanItem) => {
    const on = p.isOn(i.key);
    const pts = p.effect(i);
    return (
      <li key={i.key}>
        <button
          type="button"
          role="checkbox"
          aria-checked={on}
          onClick={() => p.toggle(i)}
          className={`flex min-h-[58px] w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${on ? 'border-positive/40 bg-positive/[.07] hover:bg-positive/10' : 'border-line-strong bg-surface-2 hover:bg-surface-3'}`}
        >
          <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-md border transition-colors ${on ? 'border-positive bg-positive text-accent-ink' : 'border-mute text-transparent'}`}>
            <IconCheck size={16} />
          </span>
          {i.domain && <Favicon domain={i.domain} size={20} />}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-medium leading-tight">{i.domain ? i.name : `${i.name} to clean up`}</span>
            <span className="mt-0.5 block truncate text-[12px] text-mute">
              {i.domain ? `${KIND[i.category]} · ${JOB[i.category]}` : wholeFootprint ? 'The rest of your footprint' : 'Every other record and old account'}
            </span>
          </span>
          <span className={`num shrink-0 text-[13px] font-medium ${on ? 'text-positive-ink' : 'text-mute'}`}>{pts ? `-${pts} pts` : '<1 pt'}</span>
        </button>
      </li>
    );
  };

  return (
    <section className="card grid grid-cols-1 gap-6 p-4 sm:p-7 lg:grid-cols-[1.15fr_1fr] lg:gap-12" aria-labelledby="plan-title">
      <div className="min-w-0">
        <h2 id="plan-title" className="text-[24px] font-medium leading-tight tracking-tight sm:text-[30px]">Want to see what happens if you wipe the wildest hits?</h2>
        <p className="mt-1.5 text-[15px] leading-relaxed text-mute">Totally optional. Tick anything you wish didn&apos;t trace back to you and watch your score drop.</p>
        <ul className="mt-4 grid grid-cols-1 gap-2">{plan.items.map(row)}</ul>
      </div>

      <div className="flex min-w-0 flex-col justify-center">
        <p className="sr-only" aria-live="polite">
          Score today {plan.now}, about {after} with {count} removal{count === 1 ? '' : 's'}.
        </p>
        <div aria-hidden>
          <div className="flex items-end gap-2.5 sm:gap-6">
            <p>
              <span className={`num block text-[46px] font-medium leading-none tracking-tighter sm:text-[60px] ${nowText}`}>{plan.now}</span>
              <span className="mt-2 block text-[14px] text-mute">Today</span>
            </p>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="mb-10 h-[22px] w-[22px] shrink-0 text-silver sm:mb-9 sm:h-[30px] sm:w-[30px]"><path d="M3 12h18M15 6l6 6-6 6" /></svg>
            <p>
              <span className={`count-live num block text-[46px] font-medium leading-none tracking-tighter sm:text-[60px] ${drop ? 'text-positive' : 'text-mute'}`} style={{ ['--n' as string]: after }} />
              <span className="mt-2 block whitespace-nowrap text-[14px] text-silver">If you wipe them</span>
            </p>
            {drop > 0 && <span className="num mb-9 ml-auto whitespace-nowrap rounded-lg border border-positive/40 bg-positive/10 px-2 py-1.5 text-[13px] font-medium text-positive-ink sm:px-2.5 sm:text-[14px]">-{drop} pts</span>}
          </div>
          <div className="mt-5 grid gap-2.5">
            {bar('Today', plan.now, nowFill)}
            {bar('After', after, 'bg-positive')}
          </div>
        </div>
        <p className="mt-5 text-[14px] leading-relaxed text-mute">
          {count ? (
            <>
              <b className="font-medium text-positive-ink">{count} hit{count === 1 ? '' : 's'} to wipe</b> · about {time} of your time in total. Your report has the removal link and steps for each one.
            </>
          ) : (
            'Nothing selected yet. Tick a row to see what it does to your score.'
          )}
        </p>
        <button type="button" onClick={() => openCheckout({})} className="btn-ghost mt-4 border-positive/40!">
          {count ? `Reveal all, with my ${count}-hit wipe list` : 'Reveal everything'}
        </button>
      </div>
    </section>
  );
}
