# Backend Guide

## The Four Backend Runtimes

All adapters implement the same `BackendPort` interface from `packages/shared`. Your registered callables, routes, and scheduled handlers are **identical** across runtimes — only the top and bottom of `src/index.ts` and the `package.json` dependencies change.

```
┌──────────────────────────────────────────────────────────────┐
│         packages/functions/src/index.ts  (or vercel/api)     │
│                                                              │
│       registerCallable / registerRoute / registerScheduled   │
│                                                              │
│  ┌──────────────┐  ┌──────────┐  ┌──────┐  ┌────────────┐  │
│  │CloudFunctions│  │ Express  │  │ Bun  │  │  Vercel    │  │
│  │  Adapter     │  │ Adapter  │  │Adapt.│  │ (Express)  │  │
│  └──────────────┘  └──────────┘  └──────┘  └────────────┘  │
└──────────────────────────────────────────────────────────────┘
```

### Cloud Functions (default)

**When to choose it**: No servers to manage, zero infrastructure, automatic scaling. Cold starts apply (typically 1–3s for the first invocation after idle). Firebase deploy workflow: `firebase deploy --only functions`.

```ts
// packages/functions/src/index.ts — top
import * as admin from 'firebase-admin';
import { CloudFunctionsAdapter } from '@pyrestack/adapter-cloud-functions';

admin.initializeApp();  // ADC credentials automatic in Cloud Functions runtime
const adapter = new CloudFunctionsAdapter({ region: 'us-central1' });

// ... register callables/routes ...

// bottom
export = adapter.getExports();
```

### Express (Node 22 server)

**When to choose it**: Full control over the server, persistent connections, middleware, or a hosting platform like Railway, Render, or a VPS. Requires a service account credential. Handles warm requests with no cold starts once running.

```ts
// packages/functions/src/index.ts — top
import * as admin from 'firebase-admin';
import { ExpressAdapter } from '@pyrestack/adapter-express';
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

**When to choose it**: Same use cases as Express (long-lived server, external hosting) but with the Bun runtime. Faster startup than Node, TypeScript runs natively without a compile step.

```ts
// packages/functions/src/index.ts — top
import * as admin from 'firebase-admin';
import { BunAdapter } from '@pyrestack/adapter-bun';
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

### Vercel Serverless (`packages/vercel`)

**When to choose it**: Free hosting with zero server management. Same as Cloud Functions deployment model but on Vercel's infrastructure — useful when you want Vercel's global CDN for both the frontend and backend. Max 60s per request (300s on Pro). Uses the same `ExpressAdapter` under the hood.

```ts
// packages/vercel/api/index.ts
import * as admin from 'firebase-admin';
import { ExpressAdapter } from '@pyrestack/adapter-express';
import { initAdmin } from '../../shared/src/helpers/initAdmin';

initAdmin();  // reads SERVICE_ACCOUNT_JSON from Vercel env vars
const adapter = new ExpressAdapter({
  cors: { origin: process.env.CORS_ORIGIN },
  verifyToken: (token) => admin.auth().verifyIdToken(token),
});

// ... register callables/routes — identical to functions/src/index.ts ...

export default adapter.getApp();  // Vercel expects a Node.js http.Handler
```

The `getApp()` method returns the underlying Express app for Vercel's serverless runtime. See [`packages/vercel/README.md`](../packages/vercel/README.md) for the full deployment guide.

**Timeout limits:**

| Platform | Max duration |
|---|---|
| Vercel Hobby | 60 seconds |
| Vercel Pro | 300 seconds |
| Firebase Cloud Functions | 540 seconds (9 min) |
| Express/Bun (self-hosted) | No limit |

For AI/video workloads that exceed the timeout, use the `startJob()`/`pollJob()` two-step pattern so each HTTP request completes in seconds.

---

## Choosing a Runtime

| | Cloud Functions | Vercel | Express | Bun |
|---|---|---|---|---|
| **Cost** | Pay-per-use (free tier) | Free hobby | ~$5/mo | ~$3/mo |
| **Cold starts** | Yes | Yes | No | No |
| **Max request duration** | 540s | 60s / 300s | Unlimited | Unlimited |
| **Deploy** | `firebase deploy` | `vercel --prod` | Docker/Railway | Fly.io/VPS |
| **Dev** | `firebase emulators:start` | `vercel dev` | `tsx watch` | `bun --watch` |
| **Auth init** | Automatic (ADC) | `initAdmin()` | `initAdmin()` | `initAdmin()` |
| **Best for** | Firebase-first projects | Frontend + backend on Vercel | Full server control | Fast startup |

---

## Registering Backend Operations

### `registerCallable(name, handler)` — standard pattern

Use this for **all** application operations: create, read, update, delete. Always POST under the hood.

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

// With Zod validation
import { z } from 'zod';
import { withValidation } from '@pyrestack/shared';

const CreatePostSchema = z.object({ title: z.string().min(1), body: z.string() });

adapter.registerCallable(
  'createPost',
  withValidation(CreatePostSchema, (data, ctx) =>
    withAuth(ctx, async (uid) => {
      // data is fully typed and validated
      const ref = admin.firestore().collection('posts').doc();
      await ref.set({ id: ref.id, ...data, authorId: uid, createdAt: new Date() });
      return { id: ref.id };
    }),
  ),
);
```

In Express, Bun, and Vercel adapters, callables are mounted at `POST /__callable/<name>` and expect a `{ data: ... }` request body.

### `registerRoute(method, path, handler)` — raw HTTP only

Use only for webhooks (Stripe, GitHub), file upload endpoints, or endpoints that need specific HTTP verbs or status codes.

```ts
adapter.registerRoute('GET', '/health', async (_req, res) => {
  res.json({ status: 'ok' });
});

adapter.registerRoute('POST', '/webhooks/stripe', async (req, res) => {
  const sig = req.headers['stripe-signature'];
  if (!sig) { res.status(400).json({ error: 'missing signature' }); return; }
  res.json({ received: true });
});
```

### `registerScheduled(name, cronExpr, handler)` — scheduled jobs

- **Cloud Functions**: triggers via Cloud Scheduler automatically.
- **Express / Bun / Vercel**: exposes `GET /__scheduled/<name>`. Call from a Vercel Cron Job, GitHub Actions, or any external cron service.

```ts
adapter.registerScheduled('dailyCleanup', 'every 24 hours', async (_event) => {
  // archive old records, send digest emails, etc.
});
```

Vercel cron configuration (`vercel.json`):
```json
{
  "crons": [
    { "path": "/__scheduled/dailyCleanup", "schedule": "0 0 * * *" }
  ]
}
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

### `requireAuth(context)` — assertion guard

Throws `ApiError(401)` if `context.auth` is not set.

```ts
adapter.registerCallable('adminAction', (_data, ctx) =>
  withErrorHandling(async () => {
    requireAuth(ctx);
    return doSomething(ctx.auth.uid);
  }),
);
```

### `requireAdmin(context)` — admin check

Throws `ApiError(403)` if `context.auth.token.admin !== true`.

```ts
adapter.registerCallable('approveUser', (data: { userId: string }, ctx) =>
  withErrorHandling(async () => {
    requireAdmin(ctx);
    await admin.firestore().collection('users').doc(data.userId).update({ approved: true });
    return { ok: true };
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

## Input Validation (`withValidation`)

`withValidation` wraps a callable handler with Zod schema validation. Works with Zod v3 and v4.

```ts
import { z } from 'zod';
import { withValidation } from '@pyrestack/shared';

const UpdateUserSchema = z.object({
  name: z.string().min(2).max(50),
  bio: z.string().max(200).optional(),
});

adapter.registerCallable(
  'updateUser',
  withValidation(UpdateUserSchema, (data, ctx) =>
    withAuth(ctx, async (uid) => {
      // data: { name: string; bio?: string } — already validated
      await admin.firestore().collection('users').doc(uid).update(data);
      return { ok: true };
    }),
  ),
);
```

On validation failure, the handler returns `{ code: 422, message: 'Validation failed', details: ['name: too short'] }` without executing the handler body.

---

## `ApiError` and Error Flow

```ts
export class ApiError extends Error {
  code: number;
  constructor(code: number, message: string) { ... }
  toResponse(): { code: number; message: string } { ... }
}

export const ErrorCode = {
  UNAUTHORIZED:  401,
  FORBIDDEN:     403,
  NOT_FOUND:     404,
  CONFLICT:      409,
  UNPROCESSABLE: 422,
  INTERNAL:      500,
} as const;
```

**Server-side flow:**
```
handler throws ApiError(404, 'Post not found')
  → caught by withErrorHandling
  → returned as { code: 404, message: 'Post not found' }
  → Express/Bun/Vercel adapter serialises as HTTP 404 { error: { code, message } }
```

**Frontend propagation** — `createCaller` re-throws as an `ApiError` instance:
```ts
try {
  await updatePost({ postId: '123', title: 'New title' });
} catch (e) {
  if (e instanceof ApiError && e.code === 403) {
    // handle forbidden
  }
}
```

---

## Service Account for Express, Bun, and Vercel

`initAdmin()` handles Firebase Admin SDK initialisation. Call it once before any `firebase-admin` usage.

**Credential resolution order:**
1. `SERVICE_ACCOUNT_JSON` — inline JSON string (recommended for secrets managers, Vercel env vars)
2. `SERVICE_ACCOUNT_PATH` — file path to a service account JSON file
3. `GOOGLE_APPLICATION_CREDENTIALS` — ADC standard var
4. Platform ADC — automatic on Cloud Run, GKE, GCE

```bash
# Vercel — paste the full JSON from Firebase Console → Project Settings → Service Accounts
SERVICE_ACCOUNT_JSON='{"type":"service_account","project_id":"..."}'

# Railway / Render — file path works too
SERVICE_ACCOUNT_PATH=/run/secrets/firebase-sa.json
```

**Important**: `initAdmin` and `AdminClientProvider` are intentionally **not** exported from the shared package's main barrel. Import them directly with relative paths:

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
| `packages/<name>/package.json` | Dependencies, devDependencies, scripts, `type` field |
| `packages/<name>/build.mjs` | esbuild `format`, `external` list, `alias` map |
| `firebase.json` | Adds or removes the codebase entry from `functions[]` |

The registered callables, routes, and scheduled functions in the **middle section** are preserved unchanged.

---

## Frontend API Client

```ts
// packages/app/src/helpers/api.ts
import { createCaller, apiConfigFromEnv } from '@shared/helpers/api';
import type { User } from '@shared/models/User';

const config = apiConfigFromEnv(import.meta.env);  // reads VITE_BACKEND, VITE_BACKEND_URL, etc.

export const ping       = createCaller<void, { pong: boolean }>('ping', config);
export const getProfile = createCaller<void, User>('getProfile', config);
export const updateUser = createCaller<{ id: string; name: string }, User>('updateUser', config);
```

`.env.local` for Cloud Functions:
```
VITE_BACKEND=cloud-functions
VITE_BACKEND_REGION=us-central1
```

`.env.local` for Express, Bun, or Vercel:
```
VITE_BACKEND=express
VITE_BACKEND_URL=http://localhost:8080   # or your Vercel URL in production
```

Auth token attachment is automatic — no manual `Authorization` header management needed.
