/**
 * Every site once before any site repeats, otherwise in the given order: two listings on one site never sit side by side
 * while another site is waiting.
 */
export function spreadSites<T extends { sourceDomain: string }>(items: T[]): T[] {
  const seen = new Map<string, number>();
  return items
    .map((item) => {
      const round = seen.get(item.sourceDomain) ?? 0;
      seen.set(item.sourceDomain, round + 1);
      return { item, round };
    })
    .sort((a, b) => a.round - b.round)
    .map((x) => x.item);
}
