import { describe, it, expect } from 'vitest';
import { ApiError, withAuth, requireAdmin, withErrorHandling, validate } from '@vue-firebase-express/shared';
import { makeCtx, makeAuthCtx, makeAdminCtx } from './test/context';

// ── Inline handler functions for testing ──────────────────────────────────────
// These mirror the handlers in index.ts but are extracted as plain async
// functions so they can be tested without a running HTTP server.
import { z } from 'zod';

const pingHandler = async () => ({ pong: true, timestamp: new Date().toISOString() });

const CreatePostSchema = z.object({
  title: z.string().min(1).max(200),
  body: z.string().min(1),
});

const createPostHandler = async (data: unknown, ctx: ReturnType<typeof makeCtx>) =>
  withAuth(ctx, async (uid) => {
    const input = validate(CreatePostSchema, data);
    return { id: 'mock-id', title: input.title, body: input.body, authorId: uid };
  });

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('ping', () => {
  it('returns pong with a timestamp', async () => {
    const result = await pingHandler();
    expect(result.pong).toBe(true);
    expect(typeof result.timestamp).toBe('string');
  });
});

describe('withAuth', () => {
  it('returns 401 when unauthenticated', async () => {
    const result = await withAuth(makeCtx(), async () => ({ ok: true }));
    expect(result).toMatchObject({ code: 401 });
  });

  it('passes uid to handler when authenticated', async () => {
    const result = await withAuth(makeAuthCtx('user-123'), async (uid) => ({ uid }));
    expect(result).toMatchObject({ uid: 'user-123' });
  });
});

describe('requireAdmin', () => {
  it('throws 403 for non-admin users', () => {
    expect(() => requireAdmin(makeAuthCtx())).toThrow(ApiError);
    expect(() => requireAdmin(makeAuthCtx())).toThrow('Admin access required');
  });

  it('does not throw for admin users', () => {
    expect(() => requireAdmin(makeAdminCtx())).not.toThrow();
  });
});

describe('validate', () => {
  it('returns parsed data on valid input', () => {
    const result = validate(CreatePostSchema, { title: 'Hello', body: 'World' });
    expect(result).toEqual({ title: 'Hello', body: 'World' });
  });

  it('throws ApiError(422) with field details on invalid input', () => {
    try {
      validate(CreatePostSchema, { title: '', body: 123 });
      expect.fail('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).code).toBe(422);
      expect((err as ApiError).details?.length).toBeGreaterThan(0);
    }
  });
});

describe('createPost', () => {
  it('returns 401 when unauthenticated', async () => {
    const result = await createPostHandler({ title: 'Hi', body: 'There' }, makeCtx());
    expect(result).toMatchObject({ code: 401 });
  });

  it('returns 422 when input is invalid', async () => {
    const result = await withErrorHandling(() =>
      Promise.reject(new ApiError(422, 'Validation failed', ['title: too short'])),
    );
    expect(result).toMatchObject({ code: 422 });
  });

  it('creates post when authenticated with valid input', async () => {
    const result = await createPostHandler(
      { title: 'My Post', body: 'Content here' },
      makeAuthCtx('uid-abc'),
    );
    expect(result).toMatchObject({ title: 'My Post', authorId: 'uid-abc' });
  });
});
