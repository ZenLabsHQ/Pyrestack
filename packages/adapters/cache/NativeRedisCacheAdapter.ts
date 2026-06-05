/**
 * Native Redis cache adapter — TCP-based, for Express and Bun deployments.
 *
 * NOT compatible with Firebase Cloud Functions (no persistent TCP connections).
 * Use UpstashRedisCacheAdapter for serverless / Cloud Functions.
 *
 * Install: yarn add ioredis
 * Env vars: REDIS_URL (e.g. redis://localhost:6379 or redis://:password@host:6379)
 */
import Redis from 'ioredis';
import type { CachePort, CacheSetOptions } from '@vue-firebase-express/shared';

export interface NativeRedisCacheAdapterOptions {
  /**
   * Redis connection URL.
   * Format: redis://[:password@]host[:port][/db]
   * Example: redis://localhost:6379
   *          redis://:secret@redis.internal:6379/0
   * From env: REDIS_URL
   */
  url: string;
  /**
   * Optional: pass a pre-created ioredis client instead of a URL.
   * When provided, `url` is ignored.
   */
  client?: Redis;
}

export class NativeRedisCacheAdapter implements CachePort {
  private readonly redis: Redis;

  constructor(options: NativeRedisCacheAdapterOptions) {
    this.redis = options.client ?? new Redis(options.url);
  }

  async get<T>(key: string): Promise<T | null> {
    const raw = await this.redis.get(key);
    if (raw === null) return null;
    return JSON.parse(raw) as T;
  }

  async set<T>(key: string, value: T, options?: CacheSetOptions): Promise<void> {
    const serialized = JSON.stringify(value);
    if (options?.ttlSeconds === undefined) {
      await this.redis.set(key, serialized);
    } else {
      await this.redis.set(key, serialized, 'EX', options.ttlSeconds);
    }
  }

  async delete(key: string): Promise<void> {
    await this.redis.del(key);
  }

  async exists(key: string): Promise<boolean> {
    const count = await this.redis.exists(key);
    return count > 0;
  }

  async getOrSet<T>(key: string, fn: () => Promise<T>, options?: CacheSetOptions): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) return cached;
    const value = await fn();
    await this.set(key, value, options);
    return value;
  }

  /**
   * Gracefully close the Redis connection.
   * Call this on server shutdown (SIGTERM/SIGINT).
   */
  async quit(): Promise<void> {
    await this.redis.quit();
  }
}
