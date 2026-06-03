import { describe, it, expect } from 'vitest';
import { ApiError, ErrorCode } from '../models/ApiError';

describe('ApiError', () => {
  it('stores code and message', () => {
    const err = new ApiError(ErrorCode.NOT_FOUND, 'Resource not found');
    expect(err.code).toBe(404);
    expect(err.message).toBe('Resource not found');
    expect(err.name).toBe('ApiError');
  });

  it('serializes to response shape', () => {
    const err = new ApiError(ErrorCode.UNAUTHORIZED, 'Not authenticated');
    expect(err.toResponse()).toEqual({ code: 401, message: 'Not authenticated' });
  });

  it('is an instance of Error', () => {
    const err = new ApiError(ErrorCode.INTERNAL, 'Oops');
    expect(err).toBeInstanceOf(Error);
  });
});
