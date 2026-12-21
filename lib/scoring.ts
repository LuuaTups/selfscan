import type { Category, Finding } from './search/types';

type Sig = Pick<Finding, 'signal'>;
export const isCoverage = (f: Sig) => f.signal === 'coverage';
export const isBreach = (f: Sig) => f.signal === 'breach' || f.signal === 'password_breach';
/** Everything found about this address or name. A directory they could be in (coverage) is not a finding about them. */
export const matched = <T extends Sig>(findings: T[]): T[] => findings.filter((f) => !isCoverage(f));

export const WEIGHT: Record<Category, number> = { social: 4, mention: 5, photo: 3, old_account: 6, broker: 8 };

export const isPossible = (f: Pick<Finding, 'confidence'>) => f.confidence === 'possible';
/** Without the "possible" matches and the directories nothing was matched on: what we say, refund or email about the person rests on these. */
export const confirmed = <T extends Pick<Finding, 'confidence' | 'signal'>>(findings: T[]): T[] => findings.filter((f) => !isPossible(f) && !isCoverage(f));
/** The data-broker listings a removal request is filed for: the same ones lib/checkout.ts → grant queues. */
export const removable = <T extends Pick<Finding, 'category' | 'confidence' | 'signal'>>(findings: T[]): T[] => confirmed(findings).filter((f) => f.category === 'broker');
/** What a finding adds to the score. A possible match may be someone else, so it counts half. */
export const weightOf = (f: Pick<Finding, 'category' | 'confidence' | 'signal'>) =>
  isCoverage(f) ? 1 : f.signal === 'password_breach' ? 18 : f.signal === 'breach' ? 14 : WEIGHT[f.category] * (isPossible(f) ? 0.5 : 1);

/**
 * Exposure Score 0–100 with diminishing returns, computed only from what the scan really returned.
 * Roughly: one leaked password, or five solid matches, is 60 (crimson). The six directories alone are 21: open doors, but no
 * match, so a clean address is told it is low instead of being scared with a high number.
 */
export function exposureScore(findings: Finding[]): number {
  return scoreOfWeight(findings.reduce((a, f) => a + weightOf(f), 0));
}

/** The same score from a total weight, for the browser (it gets weights, never the sealed findings). Levels off at 96: no scan sees everything, so none says 100. */
export function scoreOfWeight(w: number): number {
  return Math.max(0, Math.round(96 * (1 - Math.exp(-w / 24))));
}

/** Colour tier: crimson from 60, amber from 35, emerald below. Every score on the site is coloured by this one rule. */
export type Severity = 'high' | 'medium' | 'low';
export const severity = (score: number): Severity => (score >= 60 ? 'high' : score >= 35 ? 'medium' : 'low');

export function countByCategory(findings: Pick<Finding, 'category'>[]) {
  const out: Record<Category, number> = { social: 0, mention: 0, photo: 0, old_account: 0, broker: 0 };
  for (const f of findings) out[f.category]++;
  return out;
}

/** The 2 most surprising findings, from different sources when possible. */
export function topSurprising<T extends Pick<Finding, 'surprise' | 'sourceDomain'>>(findings: T[], n = 2): T[] {
  const sorted = [...findings].sort((a, b) => b.surprise - a.surprise);
  const out: T[] = [];
  for (const f of sorted) {
    if (out.length >= n) break;
    if (!out.some((o) => o.sourceDomain === f.sourceDomain)) out.push(f);
  }
  for (const f of sorted) if (out.length < n && !out.includes(f)) out.push(f);
  return out;
}

/** Identity label for the share card (people share identities, not numbers). */
export function archetype(score: number) {
  if (score >= 80) return { label: 'The Open Book', line: 'Almost everything about you is one search away.' };
  if (score >= 60) return { label: 'The Easy Find', line: 'A stranger gets the full picture in minutes.' };
  if (score >= 40) return { label: 'The Half-Hidden', line: 'Findable — if someone knows where to look.' };
  if (score >= 20) return { label: 'The Low Profile', line: 'Most strangers would come up short.' };
  return { label: 'The Ghost', line: 'The internet barely knows you exist.' };
}
