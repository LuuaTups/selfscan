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

/**
 * One of each kind in turn, the kinds in `order` first and different sites before repeats within each, so the first rows all
 * tease something else. With `lead`, every item of that kind comes first and the rest is mixed after it.
 */
export function mixKinds<T extends { sourceDomain: string }, K extends string>(items: T[], kindOf: (item: T) => K, order: readonly K[], lead?: K): T[] {
  if (lead) return [...spreadSites(items.filter((i) => kindOf(i) === lead)), ...mixKinds(items.filter((i) => kindOf(i) !== lead), kindOf, order)];
  const kinds = [...new Set([...order, ...items.map(kindOf)])];
  const queues = kinds.map((k) => spreadSites(items.filter((i) => kindOf(i) === k)));
  return Array.from({ length: Math.max(0, ...queues.map((q) => q.length)) }, (_, n) => queues.flatMap((q) => q.slice(n, n + 1))).flat();
}
