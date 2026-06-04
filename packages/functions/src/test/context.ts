import type { CallableContext } from '@vue-firebase-express/shared';

/** Build a mock CallableContext for unit tests */
export function makeCtx(overrides?: Partial<CallableContext>): CallableContext {
  return { requestId: 'test-request-id', ...overrides };
}

export function makeAuthCtx(uid = 'test-uid', tokenOverrides?: Record<string, unknown>): CallableContext {
  return {
    requestId: 'test-request-id',
    auth: { uid, token: { uid, email: 'test@example.com', ...tokenOverrides } },
  };
}

export function makeAdminCtx(uid = 'admin-uid'): CallableContext {
  return makeAuthCtx(uid, { admin: true });
}
