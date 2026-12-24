/**
 * Every site once before any site repeats, otherwise in the given order: two listings on one site never sit side by side
 * while another site is waiting.
 */
export function spreadSites<T extends { sourceDomain: string }>(items: T[], keyOf: (item: T) => string = (i) => i.sourceDomain, shown: Iterable<string> = []): T[] {
  const seen = new Map<string, number>();
  for (const k of shown) seen.set(k, (seen.get(k) ?? 0) + 1);
  return items
    .map((item) => {
      const key = keyOf(item);
      const round = seen.get(key) ?? 0;
      seen.set(key, round + 1);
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

/**
 * The order of the sealed rows, strongest first. Rows are grouped by `tierOf` (lower is stronger: tied to the address or
 * username, then a likely name match, then a possible one, then a namesake's crime or death page), and a weaker group never
 * goes before a stronger one. Within a group the kinds take turns (mixKinds), and every source (`keyOf`) shows once before
 * any repeats, so five commit rows from one site or three namesake accounts on one forum don't fill the first screen.
 * `shown`: sources already visible above the rows. With `lead`, that kind's rows come first, strongest first.
 * Nothing is dropped: the result has exactly the items it was given.
 */
export function rankRows<T extends { sourceDomain: string }, K extends string>(
  items: T[],
  o: { kindOf: (item: T) => K; order: readonly K[]; tierOf: (item: T) => number; lead?: K; keyOf?: (item: T) => string; shown?: Iterable<string> },
): T[] {
  const keyOf = o.keyOf ?? ((i: T) => i.sourceDomain);
  const shown = [...(o.shown ?? [])];
  const groups = (list: T[], arrange: (g: T[]) => T[]) =>
    [...new Set(list.map(o.tierOf))].sort((a, b) => a - b).flatMap((t) => spreadSites(arrange(list.filter((i) => o.tierOf(i) === t)), keyOf, shown));
  const lead = o.lead === undefined ? [] : items.filter((i) => o.kindOf(i) === o.lead);
  const rest = o.lead === undefined ? items : items.filter((i) => o.kindOf(i) !== o.lead);
  return [...groups(lead, (g) => g), ...groups(rest, (g) => mixKinds(g, o.kindOf, o.order))];
}
