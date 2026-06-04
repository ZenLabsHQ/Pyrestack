import { ApiError } from '../models/ApiError';
import type { CallableContext, CallableHandler } from '../ports/Backend.port';

export interface RateLimiter {
  /** Throws ApiError(429) if the key is over the limit. */
  check(key: string): Promise<void>;
}

/**
 * In-memory rate limiter — suitable for single-instance servers (Express, Bun).
 * NOT suitable for Cloud Functions (stateless, multi-instance).
 */
export function createMemoryRateLimiter(options: { windowMs: number; max: number }): RateLimiter {
  const windows = new Map<string, { count: number; resetAt: number }>();
  return {
    async check(key: string) {
      const now = Date.now();
      const entry = windows.get(key);
      if (!entry || now > entry.resetAt) {
        windows.set(key, { count: 1, resetAt: now + options.windowMs });
        return;
      }
      entry.count++;
      if (entry.count > options.max) {
        throw new ApiError(429, 'Too many requests — please slow down');
      }
    },
  };
}

/**
 * Wraps a callable handler with rate limiting.
 * The keyFn determines the bucket (default: by authenticated UID).
 */
export function withRateLimit<TData, TResult>(
  limiter: RateLimiter,
  handler: CallableHandler<TData, TResult>,
  keyFn?: (data: TData, ctx: CallableContext) => string,
): CallableHandler<TData, TResult> {
  return async (data, ctx) => {
    const key = keyFn ? keyFn(data, ctx) : (ctx.auth?.uid ?? 'anonymous');
    await limiter.check(key);
    return handler(data, ctx);
  };
}
