/**
 * In-memory TTL cache with periodic pruning and in-flight request coalescing.
 * Prevents duplicate concurrent DB/API calls (thundering herd) on hot keys.
 */
export class TtlCache {
  constructor({ defaultTtlMs = 30_000, pruneIntervalMs = 60_000 } = {}) {
    this.defaultTtlMs = defaultTtlMs;
    this.store = new Map();
    this.inFlight = new Map();

    const timer = setInterval(() => this.prune(), pruneIntervalMs);
    timer.unref();
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key, value, ttlMs = this.defaultTtlMs) {
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
    return value;
  }

  delete(key) {
    this.store.delete(key);
  }

  invalidatePrefix(prefix) {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }

  clear() {
    this.store.clear();
  }

  prune() {
    const now = Date.now();
    for (const [key, entry] of this.store.entries()) {
      if (now > entry.expiresAt) {
        this.store.delete(key);
      }
    }
  }

  async getOrSet(key, fetcher, { ttlMs = this.defaultTtlMs, forceRefresh = false } = {}) {
    if (!forceRefresh) {
      const cached = this.get(key);
      if (cached !== undefined) return cached;
    }

    if (this.inFlight.has(key)) {
      return this.inFlight.get(key);
    }

    const promise = (async () => {
      try {
        const result = await fetcher();
        if (result !== undefined) {
          this.set(key, result, ttlMs);
        }
        return result;
      } finally {
        this.inFlight.delete(key);
      }
    })();

    this.inFlight.set(key, promise);
    return promise;
  }
}

export const sharedCache = new TtlCache();

