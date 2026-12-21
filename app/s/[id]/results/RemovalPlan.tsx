'use client';

import { createContext, useContext, useMemo, useState } from 'react';
import { track } from '@/components/track';
import { scoreOfWeight } from '@/lib/scoring';
import type { PlanItem, RemovalPlan } from '@/lib/view';

type PlanState = {
  plan: RemovalPlan;
  isOn: (key: string) => boolean;
  toggle: (item: PlanItem) => void;
  /** What ticking (or unticking) this row moves the score by, right now. */
  effect: (item: PlanItem) => number;
  /** Findings in the plan (a group row counts all of its own). */
  count: number;
  after: number;
  minutes: number;
  /** ids of the findings in the plan */
  ids: Set<string>;
};

const Ctx = createContext<PlanState | null>(null);
/** The removal plan the person is building: set in the simulator, shown on the sealed rows and in the checkout. Null when there is none. */
export const useRemovalPlan = () => useContext(Ctx);

export function RemovalPlanProvider({ scanId, plan, children }: { scanId: string; plan: RemovalPlan | null; children: React.ReactNode }) {
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());

  const value = useMemo<PlanState | null>(() => {
    if (!plan) return null;
    const on = plan.items.filter((i) => !off.has(i.key));
    const removed = on.reduce((a, i) => a + i.weight, 0);
    const after = scoreOfWeight(plan.total - removed);
    const ids = new Set(on.flatMap((i) => i.ids));
    const isOn = (key: string) => !off.has(key);
    return {
      plan,
      isOn,
      after,
      ids,
      count: ids.size,
      minutes: on.reduce((a, i) => a + i.minutes, 0),
      effect: (i) => Math.abs(scoreOfWeight(plan.total - removed + (isOn(i.key) ? i.weight : -i.weight)) - after),
      toggle: (i) => {
        const add = off.has(i.key);
        const next = new Set(off);
        if (add) next.delete(i.key);
        else next.add(i.key);
        setOff(next);
        track('plan_toggle', { source: i.name, category: i.category, on: add, selected: ids.size + (add ? i.ids.length : -i.ids.length) }, scanId);
      },
    };
  }, [plan, off, scanId]);

  return <Ctx value={value}>{children}</Ctx>;
}
