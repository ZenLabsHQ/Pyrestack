/**
 * Upstash Redis cache adapter — HTTP-based, works with Cloud Functions and any serverless runtime.
 *
 * Install: yarn add @upstash/redis
 * Env vars: UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN
 *
 * Get credentials at: https://console.upstash.com
 */
import { Redis } from '@upstash/redis';
import type { CachePort, CacheSetOptions } from '@vue-firebase-express/shared';

export interface UpstashRedisCacheAdapterOptions {
  /** From env: UPSTASH_REDIS_REST_URL */
  url: string;
  /** From env: UPSTASH_REDIS_REST_TOKEN */
  token: string;
}

export class UpstashRedisCacheAdapter implements CachePort {
  private readonly redis: Redis;

  constructor(options: UpstashRedisCacheAdapterOptions) {
    this.redis = new Redis({ url: options.url, token: options.token });
  }

  async get<T>(key: string): Promise<T | null> {
    return this.redis.get<T>(key);
  }

  async set<T>(key: string, value: T, options?: CacheSetOptions): Promise<void> {
    if (options?.ttlSeconds === undefined) {
      await this.redis.set(key, value);
    } else {
      await this.redis.set(key, value, { ex: options.ttlSeconds });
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
}
