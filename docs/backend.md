# Backend Guide

## The Three Backend Runtimes

All three adapters implement the same `BackendPort` interface from `packages/shared`. Your registered callables, routes, and scheduled handlers are identical across runtimes — only the top and bottom of `src/index.ts` and the `package.json` dependencies change.

```
┌──────────────────────────────────────────────────┐
│              packages/functions/src/index.ts      │
│                                                  │
│  registerCallable / registerRoute / registerScheduled  │
│                                                  │
│  ┌────────────────┐  ┌────────────┐  ┌────────┐  │
│  │CloudFunctions  │  │ Express    │  │  Bun   │  │
│  │ Adapter        │  │ Adapter    │  │ Adapter│  │
│  └────────────────┘  └────────────┘  └────────┘  │
└──────────────────────────────────────────────────┘
```

### Cloud Functions (default)

**When to choose it**: No servers to manage, zero infrastructure, automatic scaling. Cold starts apply (typically 1–3 s for the first invocation after idle). Firebase deploy workflow: `firebase deploy --only functions`.

```ts
// packages/functions/src/index.ts — top
import * as admin from 'firebase-admin';
import { CloudFunctionsAdapter } from '@vue-firebase-express/adapter-cloud-functions';

admin.initializeApp();  // ADC credentials automatic in Cloud Functions runtime
const adapter = new CloudFunctionsAdapter({ region: 'us-central1' });

// ... register callables/routes ...

// bottom
export = adapter.getExports();
```

### Express (Node 22 server)

**When to choose it**: Need full control over the server, persistent connections, middleware, or a hosting platform like Railway, Render, or a VPS. Requires a service account credential (see below). Handles warm requests with no cold starts once running.

```ts
// packages/functions/src/index.ts — top
import * as admin from 'firebase-admin';
import { ExpressAdapter } from '@vue-firebase-express/adapter-express';
import { initAdmin } from '../../shared/src/helpers/initAdmin';

initAdmin();  // reads SERVICE_ACCOUNT_JSON / SERVICE_ACCOUNT_PATH / ADC
const adapter = new ExpressAdapter({
  verifyToken: (token) => admin.auth().verifyIdToken(token),
});

// ... register callables/routes ...

// bottom
void adapter.start(parseInt(process.env.PORT ?? '8080'));
```

Dev command: `tsx watch src/index.ts`

### Bun/Hono

**When to choose it**: Same use cases as Express (long-lived server, external hosting) but with the Bun runtime. Faster startup than Node, TypeScript runs natively without a compile step, uses Hono as the HTTP framework under the hood.

```ts
// packages/functions/src/index.ts — top
import * as admin from 'firebase-admin';
import { BunAdapter } from '@vue-firebase-express/adapter-bun';
import { initAdmin } from '../../shared/src/helpers/initAdmin';

initAdmin();
const adapter = new BunAdapter({
  verifyToken: (token) => admin.auth().verifyIdToken(token),
});

// ... register callables/routes ...

// bottom
void adapter.start(parseInt(process.env.PORT ?? '8080'));
```

Dev command: `bun --watch src/index.ts`

---

## Registering Backend Operations

### `registerCallable(name, handler)` — standard pattern

Use this for **all** application operations: create, read, update, delete. Always `POST` under the hood. The callable name carries the intent — no HTTP verbs needed.

```ts
// Public — no auth
adapter.registerCallable('ping', async () => ({
  pong: true,
  timestamp: new Date().toISOString(),
}));

// Auth required
adapter.registerCallable('getProfile', (_data, ctx) =>
  withAuth(ctx, async (uid) => {
    return new UserDatabase({ provider: new AdminClientProvider({ context: { auth: { uid } } }) }).get(uid);
  }),
);

// Create
adapter.registerCallable('createPost', (data: { title: string; body: string }, ctx) =>
  withAuth(ctx, async (uid) => {
    const ref = admin.firestore().collection('posts').doc();
    await ref.set({ id: ref.id, title: data.title, body: data.body, authorId: uid, createdAt: new Date() });
    return { id: ref.id };
  }),
);

// Update
adapter.registerCallable('updatePost', (data: { postId: string; title?: string }, ctx) =>
  withAuth(ctx, async (uid) => {
    const ref = admin.firestore().collection('posts').doc(data.postId);
    await ref.update({ ...(data.title && { title: data.title }), updatedAt: new Date() });
    return { ok: true };
  }),
);

// Delete
adapter.registerCallable('deletePost', (data: { postId: string }, ctx) =>
  withAuth(ctx, async (uid) => {
    await admin.firestore().collection('posts').doc(data.postId).delete();
    return { ok: true };
  }),
);
```

In Express and Bun adapters, callables are mounted at `POST /__callable/<name>` and expect a `{ data: ... }` request body.

### `registerRoute(method, path, handler)` — raw HTTP only

Use only for webhooks (Stripe, GitHub), file upload endpoints, or any endpoint that needs specific HTTP verbs or status codes (`204`, `302`, etc.). Auth is **not** automatic — check `req.headers['authorization']` yourself.

```ts
adapter.registerRoute('GET', '/health', async (_req, res) => {
  res.json({ status: 'ok' });
});

adapter.registerRoute('POST', '/webhooks/stripe', async (req, res) => {
  const sig = req.headers['stripe-signature'];
  if (!sig) { res.status(400).json({ error: 'missing signature' }); return; }
  // verify Stripe signature, handle event
  res.json({ received: true });
});
```

Path parameters work as normal:

```ts
adapter.registerRoute('GET', '/files/:fileId', async (req, res) => {
  const { fileId } = req.params;
  res.json({ fileId });
});
```

### `registerScheduled(name, cronExpr, handler)` — scheduled jobs

- **Cloud Functions**: triggers via Cloud Scheduler automatically using the cron expression.
- **Express / Bun**: exposes `GET /__scheduled/<name>`. Call it from GitHub Actions, Cloud Scheduler (as an HTTP target), or any external cron service.

```ts
adapter.registerScheduled('dailyCleanup', 'every 24 hours', async (_event) => {
  console.log('[dailyCleanup] running');
  // archive old records, send digest emails, etc.
});
```

Express/Bun emit a warning at startup:

```
[ExpressAdapter] "dailyCleanup" scheduled as "every 24 hours".
Call GET /__scheduled/dailyCleanup from an external cron service.
```

---

## Auth Middleware

All middleware lives in `packages/shared/src/helpers/backend.ts`.

### `withAuth(context, fn)` — the main wrapper

Combines `requireAuth` and `withErrorHandling`. Use this for any callable that requires an authenticated user.

```ts
adapter.registerCallable('getProfile', (_data, ctx) =>
  withAuth(ctx, async (uid) => {
    // uid is guaranteed non-null here
    return getUserById(uid);
  }),
);
```

**Flow**: verifies `ctx.auth` is set → calls `fn(uid)` → catches `ApiError` and returns `{ code, message }` instead of throwing.

### `requireAuth(context)` — assertion guard

Throws `ApiError(401)` if `context.auth` is not set. Used when you need to access the full token after verifying auth:

```ts
adapter.registerCallable('adminAction', (_data, ctx) =>
  withErrorHandling(async () => {
    requireAuth(ctx);
    // ctx.auth.uid and ctx.auth.token are now typed as non-null
    return doSomething(ctx.auth.uid);
  }),
);
```

### `requireAdmin(context)` — admin check

Calls `requireAuth` first, then throws `ApiError(403)` if `context.auth.token.admin !== true`. The `admin` claim must be set on the Firebase ID token via the Admin SDK (`admin.auth().setCustomUserClaims(uid, { admin: true })`).

```ts
adapter.registerCallable('approveUser', (data: { userId: string }, ctx) =>
  withErrorHandling(async () => {
    requireAdmin(ctx);  // throws ApiError(403) if not admin
    await admin.firestore().collection('users').doc(data.userId).update({ approved: true });
    return { ok: true };
  }),
);
```

### `withErrorHandling(fn)` — standalone error wrapper

Wraps any async function. Catches `ApiError` instances and returns `{ code, message }` as a plain object rather than throwing. Any other error propagates normally.

```ts
adapter.registerCallable('myOp', (_data, ctx) =>
  withErrorHandling(async () => {
    // ... your logic
  }),
);
```

### Auth middleware summary

| Helper | Throws if no auth | Throws if not admin | Catches ApiError |
|--------|-------------------|---------------------|-----------------|
| `withErrorHandling` | No | No | Yes |
| `requireAuth` | Yes (401) | No | No |
| `requireAdmin` | Yes (401) | Yes (403) | No |
| `withAuth` | Yes (401) | No | Yes |

---

## `ApiError` and Error Flow

`ApiError` is defined in `packages/shared/src/models/ApiError.ts`.

```ts
export class ApiError extends Error {
  code: number;
  constructor(code: number, message: string) { ... }
  toResponse(): { code: number; message: string } { ... }
}

export const ErrorCode = {
  UNAUTHORIZED: 401,
  FORBIDDEN:    403,
  NOT_FOUND:    404,
  CONFLICT:     409,
  UNPROCESSABLE: 422,
  INTERNAL:     500,
  USER_NOT_FOUND: 4001,
} as const;
```

### Server-side flow

```
handler throws ApiError(404, 'Post not found')
  → caught by withErrorHandling
  → returned as { code: 404, message: 'Post not found' }
  → ExpressAdapter/BunAdapter serialises as HTTP 404 { error: { code, message } }
```

For Cloud Functions, `withErrorHandling` returns the error object as the callable result (no HTTP error), and the frontend detects it by checking for `code` and `message` fields.

### Frontend propagation

`createCaller` (in `packages/shared/src/helpers/api.ts`) re-throws as a new `ApiError` instance on the client:

```ts
// cloud-functions mode — detects error shape in result.data
if (raw !== null && typeof raw === 'object' && 'code' in raw && 'message' in raw) {
  throw new ApiError(raw.code as number, raw.message as string);
}

// express/bun mode — detects HTTP error or json.error
if (!response.ok || json.error) {
  throw new ApiError(response.status, json.error?.message ?? 'Request failed');
}
```

In Vue components or Pinia stores, catch `ApiError` by checking `instanceof`:

```ts
import { ApiError } from '@shared/models/ApiError';

try {
  await updatePost({ postId: '123', title: 'New title' });
} catch (e) {
  if (e instanceof ApiError && e.code === 403) {
    // handle forbidden
  }
}
```

---

## Service Account for Express and Bun

`initAdmin()` (in `packages/shared/src/helpers/initAdmin.ts`) handles Firebase Admin SDK initialisation for Express/Bun environments. Call it once before any `firebase-admin` usage.

**Credential resolution order:**

1. `SERVICE_ACCOUNT_JSON` env var — inline JSON string (recommended for Docker / secrets managers)
2. `SERVICE_ACCOUNT_PATH` env var — file path to a service account JSON file
3. `GOOGLE_APPLICATION_CREDENTIALS` env var — picked up automatically by ADC
4. Platform ADC — works automatically on Cloud Run, GKE, GCE (no config needed)

```ts
// In packages/<name>/src/index.ts
import { initAdmin } from '../../shared/src/helpers/initAdmin';

initAdmin();  // must be called before new admin.auth() / admin.firestore()

// Optional: pass storage bucket or custom database URL
initAdmin({ storageBucket: 'my-project.appspot.com' });
```

**Important**: `initAdmin` and `AdminClientProvider` are intentionally **not** exported from the shared package's main `index.ts` barrel. Always import them directly with relative paths to avoid bundling `firebase-admin` into browser builds:

```ts
import { initAdmin } from '../../shared/src/helpers/initAdmin';
import { AdminClientProvider } from '../../shared/src/providers/AdminClientProvider';
```

---

## Switching Adapters

The interactive scaffold handles the full switch automatically:

```bash
yarn scaffold
# Choose: Switch adapter → Backend package → select package → select new runtime
```

Files modified by the scaffold:

| File | What changes |
|------|-------------|
| `packages/<name>/src/index.ts` | Top import block + bottom export/start line |
| `packages/<name>/package.json` | Dependencies (express/cors/hono), devDependencies, scripts, `type` field (`commonjs` ↔ `module`) |
| `packages/<name>/build.mjs` | esbuild `format` (`cjs` ↔ `esm`), `external` list, `alias` map |
| `firebase.json` | Adds or removes the codebase entry from `functions[]` |

The registered callables, routes, and scheduled functions in the **middle section** of `index.ts` are preserved unchanged.

After switching:

```bash
yarn install
yarn <package-name>:build   # or: bun --watch src/index.ts for Bun dev
```

---

## Frontend API Client

The frontend calls backend functions through typed callers created by `createCaller`.

### Setup (`packages/app/src/helpers/api.ts`)

```ts
import { createCaller, apiConfigFromEnv } from '@shared/helpers/api';
import type { User } from '@shared/models/User';

// Reads VITE_BACKEND, VITE_BACKEND_URL, VITE_BACKEND_REGION from .env.local
const config = apiConfigFromEnv(import.meta.env);

export const ping       = createCaller<void, { pong: boolean }>('ping', config);
export const getProfile = createCaller<void, User>('getProfile', config);
export const updateUser = createCaller<{ id: string; name: string }, User>('updateUser', config);
export const deletePost = createCaller<{ postId: string }, void>('deletePost', config);
```

### `apiConfigFromEnv(env)`

Builds an `ApiClientConfig` from Vite env vars:

```ts
interface ApiClientConfig {
  mode: 'cloud-functions' | 'express' | 'bun';
  region?: string;   // default: 'us-central1'
  baseUrl?: string;  // required for express/bun
}
```

`.env.local` for Cloud Functions:
```
VITE_BACKEND=cloud-functions
VITE_BACKEND_REGION=us-central1
```

`.env.local` for Express or Bun:
```
VITE_BACKEND=express
VITE_BACKEND_URL=http://localhost:8080
```

### Auth is automatic

- **`cloud-functions` mode**: Firebase SDK (`httpsCallable`) attaches the ID token automatically.
- **`express` / `bun` mode**: `createCaller` calls `getAuth().currentUser.getIdToken()` and attaches `Authorization: Bearer <token>` to every request.

No manual token handling is needed in the Vue component layer.

### Calling from a Vue component or Pinia store

```ts
import { getProfile, updateUser } from '@/helpers/api';
import { ApiError } from '@shared/models/ApiError';

// In a Pinia store action:
async function loadProfile() {
  try {
    const user = await getProfile();
    this.user = user;
  } catch (e) {
    if (e instanceof ApiError) {
      console.error(`[${e.code}] ${e.message}`);
    }
  }
}
```
