export interface CacheSetOptions {
  /** Seconds until the entry expires. Omit for no expiry. */
  ttlSeconds?: number;
}

/**
 * Generic key-value cache port.
 * Implemented by MemoryCacheAdapter (local dev / single-instance)
 * and UpstashRedisCacheAdapter (production, works with Cloud Functions).
 */
export interface CachePort {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T, options?: CacheSetOptions): Promise<void>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  /** Returns cached value, or calls fn(), caches the result, and returns it. */
  getOrSet<T>(key: string, fn: () => Promise<T>, options?: CacheSetOptions): Promise<T>;
}
