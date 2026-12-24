// Being a polite client of services that limit us (./free.ts, ./web.ts, ./direct.ts): honour what they say about when to come
// back, back off further every time they say no again, and never ask the same thing twice in a few minutes.

/**
 * A Retry-After header in milliseconds: seconds ("120") or an HTTP date. Null when there is none or it can't be read.
 * Capped at a day, so a broken header can't shut a service off for good.
 */
export function retryAfterMs(value: string | null | undefined, now = Date.now()): number | null {
  const v = value?.trim();
  if (!v) return null;
  if (/^\d+$/.test(v)) return Math.min(Number(v) * 1000, 24 * 3600_000);
  const at = Date.parse(v);
  return Number.isFinite(at) ? Math.min(Math.max(0, at - now), 24 * 3600_000) : null;
}

export type CooldownRule = { base: number; max: number };

/**
 * When each service may be asked again. Every refusal in a row doubles the wait (base, 2×base, 4×base… up to max), and a
 * Retry-After longer than that wins. Once the wait is over a single request is let through to see whether the service is
 * back ("probe"); the others keep away until it answers. An answer resets the count.
 */
export class Cooldowns<K extends string> {
  private until = new Map<K, number>();
  private strikes = new Map<K, number>();
  private probing = new Set<K>();
  private rules: Record<K, CooldownRule>;
  private now: () => number;
  constructor(rules: Record<K, CooldownRule>, now: () => number = Date.now) {
    this.rules = rules;
    this.now = now;
  }

  /** Whether a request may go out now. A service that was refused gets one probe at a time once its wait is over. */
  open(k: K): boolean {
    if ((this.until.get(k) ?? 0) > this.now()) return false;
    return !this.probing.has(k);
  }

  /** Called right before a request. True when it is the probe of a service that had been refused. */
  begin(k: K): boolean {
    if (!this.strikes.get(k)) return false;
    this.probing.add(k);
    return true;
  }

  /** The service answered: it is open again, and the next refusal starts from the base wait. */
  ok(k: K) {
    this.strikes.delete(k);
    this.until.delete(k);
    this.probing.delete(k);
  }

  /** The request failed for another reason (a timeout): the probe is over, nothing else changes. */
  done(k: K) {
    this.probing.delete(k);
  }

  /** The service said no. Returns the wait in ms. */
  refuse(k: K, retryAfter: number | null = null): number {
    const n = (this.strikes.get(k) ?? 0) + 1;
    this.strikes.set(k, n);
    this.probing.delete(k);
    const { base, max } = this.rules[k];
    const wait = Math.max(Math.min(max, base * 2 ** (n - 1)), retryAfter ?? 0);
    this.until.set(k, this.now() + wait);
    return wait;
  }

  /** ms until it may be asked again (0 = now). */
  waitFor(k: K): number {
    return Math.max(0, (this.until.get(k) ?? 0) - this.now());
  }

  reset() {
    this.until.clear();
    this.strikes.clear();
    this.probing.clear();
  }
}

/**
 * The answers to the last few hundred questions, for a few minutes. The same question asked again while the first is still
 * on its way waits for that answer instead of going out twice. Failures are never kept: the next one asks again.
 * Lives in memory only: the questions name the person searched for.
 */
export class TtlCache<V> {
  private store = new Map<string, { at: number; ttl: number; value: V }>();
  private pending = new Map<string, Promise<V>>();
  private max: number;
  private now: () => number;
  constructor(max = 300, now: () => number = Date.now) {
    this.max = max;
    this.now = now;
  }

  get(key: string): V | undefined {
    const hit = this.store.get(key);
    if (!hit) return undefined;
    if (this.now() - hit.at > hit.ttl) {
      this.store.delete(key);
      return undefined;
    }
    return hit.value;
  }

  set(key: string, value: V, ttl: number) {
    if (ttl <= 0) return;
    this.store.delete(key); // re-inserted last: the oldest go first when it is full
    this.store.set(key, { at: this.now(), ttl, value });
    while (this.store.size > this.max) this.store.delete(this.store.keys().next().value as string);
  }

  /** The kept answer, or `make()` once (shared by everyone who asks meanwhile), kept for `ttl(answer)` ms. */
  async once(key: string, ttl: (v: V) => number, make: () => Promise<V>): Promise<V> {
    const had = this.get(key);
    if (had !== undefined) return had;
    const running = this.pending.get(key);
    if (running) return running;
    const p = make().then(
      (v) => {
        this.pending.delete(key);
        this.set(key, v, ttl(v));
        return v;
      },
      (e) => {
        this.pending.delete(key);
        throw e;
      },
    );
    this.pending.set(key, p);
    return p;
  }

  get size() {
    return this.store.size;
  }

  clear() {
    this.store.clear();
    this.pending.clear();
  }
}
