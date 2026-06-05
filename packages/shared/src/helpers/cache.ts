import type { CachePort, CacheSetOptions } from '../ports/Cache.port';

interface CacheEntry {
  value: unknown;
  expiresAt: number | null;
}

/**
 * In-memory cache — zero dependencies, suitable for local dev and single-instance servers.
 * NOT suitable for Cloud Functions (stateless, instances don't share memory).
 * Use UpstashRedisCacheAdapter for multi-instance / Cloud Functions deployments.
 */
export class MemoryCacheAdapter implements CachePort {
  private store = new Map<string, CacheEntry>();

  async get<T>(key: string): Promise<T | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value as T;
  }

  async set<T>(key: string, value: T, options?: CacheSetOptions): Promise<void> {
    const expiresAt =
      options?.ttlSeconds !== undefined ? Date.now() + options.ttlSeconds * 1000 : null;
    this.store.set(key, { value, expiresAt });
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  async exists(key: string): Promise<boolean> {
    const entry = this.store.get(key);
    if (!entry) return false;
    if (entry.expiresAt !== null && Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return false;
    }
    return true;
  }

  async getOrSet<T>(key: string, fn: () => Promise<T>, options?: CacheSetOptions): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) return cached;
    const value = await fn();
    await this.set(key, value, options);
    return value;
  }

  /** Removes all entries (useful in tests). */
  clear(): void {
    this.store.clear();
  }
}
