import { ApiError, ErrorCode } from '../models/ApiError';
import type { CallableHandler } from '../ports/Backend.port';

// Structural schema type — compatible with Zod v3, v4, and any library that
// implements safeParse. Zod v4 renamed ZodSchema→ZodType and .errors→.issues.
type ParseableSchema<T> = {
  safeParse(data: unknown): { success: true; data: T } | { success: false; error: { issues: Array<{ path: PropertyKey[]; message: string }> } };
};

export function validate<T>(schema: ParseableSchema<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const details = result.error.issues.map((e) => `${e.path.join('.') || 'root'}: ${e.message}`);
    throw new ApiError(ErrorCode.UNPROCESSABLE, 'Validation failed', details);
  }
  return result.data;
}

// Wraps a callable handler with Zod input validation.
// Usage: adapter.registerCallable('createPost', withValidation(CreatePostSchema, handler))
export function withValidation<TData, TResult>(
  schema: ParseableSchema<TData>,
  handler: CallableHandler<TData, TResult>,
): CallableHandler<unknown, TResult> {
  return (data, ctx) => handler(validate(schema, data), ctx);
}
