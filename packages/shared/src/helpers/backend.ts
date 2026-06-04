import type { CallableContext } from '../ports/Backend.port';
import { ApiError, ErrorCode } from '../models/ApiError';
import type { ApiErrorResponse } from '../models/ApiError';

export async function withErrorHandling<T>(fn: () => Promise<T>): Promise<T | ApiErrorResponse> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof ApiError) {
      return err.toResponse();
    }
    throw err;
  }
}

export function requireAuth(
  context: CallableContext,
): asserts context is { auth: NonNullable<CallableContext['auth']> } & CallableContext {
  if (!context.auth) {
    throw new ApiError(ErrorCode.UNAUTHORIZED, 'Authentication required');
  }
}

export function requireAdmin(context: CallableContext): void {
  requireAuth(context);
  if (context.auth?.token?.admin !== true) {
    throw new ApiError(ErrorCode.FORBIDDEN, 'Admin access required');
  }
}

export function requireRole(context: CallableContext, role: string): void {
  requireAuth(context);
  if (context.auth?.token?.role !== role) {
    throw new ApiError(ErrorCode.FORBIDDEN, `Role "${role}" required`);
  }
}

export async function withAuth<T>(
  context: CallableContext,
  fn: (uid: string) => Promise<T>,
): Promise<T | ApiErrorResponse> {
  return withErrorHandling(async () => {
    requireAuth(context);
    return fn(context.auth.uid);
  });
}
