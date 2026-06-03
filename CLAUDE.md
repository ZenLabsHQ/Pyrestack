# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `yarn scaffold` — interactive generator (new frontend/backend packages, entities, switch adapters)
- `yarn dev` — runs packages/app dev server (port 3000)
- `yarn build` — builds packages/app
- `yarn functions:build` — builds packages/functions for Firebase
- `firebase emulators:start --project demo-project` — starts local emulators
- `yarn workspace @vue-firebase-express/shared tsc --noEmit` — type-check shared
- `yarn workspace @vue-firebase-express/shared vitest run` — run shared tests (if vitest.config.ts exists in shared)

## Architecture (big picture)

- Ports-and-adapters: `packages/shared/src/ports/` defines interfaces; adapters implement them.
- `BackendPort` (in shared) — implemented by `CloudFunctionsAdapter`, `ExpressAdapter`, `BunAdapter`. All app ops go through `registerCallable(name, handler)`. Raw HTTP only for webhooks/special cases via `registerRoute`.
- `DatabaseProviderPort` — `BrowserClientProvider` (Firebase JS SDK, client-side), `AdminClientProvider` (firebase-admin, server-side). Same `BaseDatabase<T>` / `ChildDatabase<T,R>` classes work with both.
- `AuthPort` — implemented by `FirebaseAuthAdapter`.
- `ChildDatabase<T,R>` — for Firestore subcollections, extends `BaseDatabase` and calls `this.provider.setParentPath(parentCollection/parentId)`.
- `defineCacheStore` / `defineArrayCacheStore` / `defineObjectCacheStore` — Pinia factory in `packages/shared/src/stores/cache.ts`. Use these for all data stores.
- Frontend env vars: `VITE_AUTH_EMULATE=yes`, `VITE_FIRESTORE_EMULATE=yes`, `VITE_FUNCTIONS_EMULATE=yes`, `VITE_BACKEND=cloud-functions|express|bun`, `VITE_BACKEND_URL`, `VITE_BACKEND_REGION`
- `packages/app/` is the main Vue app. Additional frontend packages are scaffolded alongside it.
- `packages/functions/` is the Cloud Functions backend. Switch to express or bun via `yarn scaffold` → "Switch adapter".
- `scripts/scaffold.ts` is the interactive code generator — reads/writes project files programmatically.

### Server-side (firebase-admin) imports

`AdminClientProvider` and `initAdmin` are intentionally NOT re-exported from the shared package's main `index.ts` barrel — import them directly in server-side code only to avoid bundling `firebase-admin` in browser builds:

```ts
// Use relative paths — esbuild aliases resolve the package name to a single file,
// so subpath imports like @vue-firebase-express/shared/src/... break the build.
import { initAdmin } from '../../shared/src/helpers/initAdmin';
import { AdminClientProvider } from '../../shared/src/providers/AdminClientProvider';
import { AdminStorageAdapter } from '../adapters/storage/AdminStorageAdapter';

// Cloud Functions: use admin.initializeApp() directly (ADC is automatic)
// Express / Bun:   call initAdmin() — reads SERVICE_ACCOUNT_JSON, SERVICE_ACCOUNT_PATH, or ADC
initAdmin();

// Database access — same class works server and client side
const user = await new UserDatabase({ provider: new AdminClientProvider({ context: { auth: { uid } } }) }).get(uid);

// Presigned URL for direct browser-to-GCS upload (no server proxy)
const storage = new AdminStorageAdapter();
const url = await storage.getSignedUploadUrl('avatars/uid.jpg', 'image/jpeg');
```

### Storage

- `FirebaseStorageAdapter` (browser) — in `packages/adapters/storage/`. Supports `upload()` (one-shot) and `uploadResumable()` (progress/pause/cancel for large files).
- `AdminStorageAdapter` (server) — generates presigned PUT/GET URLs so browsers upload/download directly to GCS without proxying through your server.
