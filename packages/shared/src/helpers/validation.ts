import { z } from 'zod';
import { ApiError, ErrorCode } from '../models/ApiError';
import type { CallableHandler } from '../ports/Backend.port';

export function validate<T>(schema: z.ZodSchema<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const details = result.error.errors.map((e) => `${e.path.join('.') || 'root'}: ${e.message}`);
    throw new ApiError(ErrorCode.UNPROCESSABLE, 'Validation failed', details);
  }
  return result.data;
}

// Wraps a callable handler with Zod input validation.
// Usage: adapter.registerCallable('createPost', withValidation(CreatePostSchema, handler))
export function withValidation<TData, TResult>(
  schema: z.ZodSchema<TData>,
  handler: CallableHandler<TData, TResult>,
): CallableHandler<unknown, TResult> {
  return (data, ctx) => handler(validate(schema, data), ctx);
}
