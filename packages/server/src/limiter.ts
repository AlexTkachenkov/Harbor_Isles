/** How often one visitor may ask: a token bucket per key, kept in memory only. */
export class Limiter {
  private buckets = new Map<string, { tokens: number; at: number }>();
  private burst: number;
  private perSecond: number;
  private keys: number;

  /** burst: how many at once; perSecond: how fast they come back; keys: how many visitors are remembered. */
  constructor(burst: number, perSecond: number, keys = 10_000) {
    this.burst = burst;
    this.perSecond = perSecond;
    this.keys = keys;
  }

  /** Counts one request. Returns 0 when it may go ahead, otherwise the whole seconds to wait. */
  take(key: string, now = performance.now()): number {
    const old = this.buckets.get(key);
    const tokens = old ? Math.min(this.burst, old.tokens + ((now - old.at) / 1000) * this.perSecond) : this.burst;
    const allowed = tokens >= 1;
    // Set again at the end of the map, so the first key is always the one unused for longest.
    this.buckets.delete(key);
    this.buckets.set(key, { tokens: allowed ? tokens - 1 : tokens, at: now });
    if (this.buckets.size > this.keys) this.buckets.delete(this.buckets.keys().next().value!);
    return allowed ? 0 : Math.ceil((1 - tokens) / this.perSecond);
  }

  get size() { return this.buckets.size; }
}
