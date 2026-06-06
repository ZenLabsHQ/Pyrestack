# pyrestack Boilerplate

A production-ready, ports-and-adapters scaffold for Vue 3 + Firebase projects. Backend-agnostic and UI-framework-agnostic by design.

## 1. Why Ports and Adapters

The single architectural decision that pays the most dividends here is that the same database class works identically in the browser (Firebase JS SDK) and in Cloud Functions / Express / Bun (firebase-admin SDK) because neither depends on the SDK directly — they depend on an interface. This boilerplate formalizes that pattern as a general architectural principle.

Ports and adapters (Hexagonal Architecture) separates _what your application does_ (core logic) from _how it talks to the outside world_ (databases, frameworks, SDKs). The result: swapping from Cloud Functions to Express or Bun, or from Vuetify to Tailwind, requires changing one file — the adapter wiring in `bootstrap/setupAdapters.ts` — without touching any business logic.

## 2. Provider Pattern

The provider pattern is the most important structural pattern in this codebase. The same `UserDatabase` class runs in both the Vue app and Cloud Functions because the Firestore SDK is injected, not imported.

**Before (SDK coupled directly):**
```typescript
// ❌ Breaks when used server-side — firebase/firestore doesn't work in Node without extra config
import { getFirestore, collection, doc, getDoc } from 'firebase/firestore';

async function getUser(id: string) {
  return getDoc(doc(collection(getFirestore(), 'users'), id));
}
```

**After (provider pattern):**
```typescript
// ✅ Works in browser (BrowserClientProvider) and server (AdminClientProvider)
import { UserDatabase } from '@pyrestack/shared';

// Browser (app/src/helpers/db/index.ts):
const provider = new BrowserClientProvider({ app: firebaseApp });
const user = await new UserDatabase({ provider }).get(uid);

// Server (functions/src/index.ts):
import { AdminClientProvider } from '../../shared/src/providers/AdminClientProvider';
const provider = new AdminClientProvider({ context: { auth: { uid } } });
const user = await new UserDatabase({ provider }).get(uid);
```

The `DatabaseProviderPort` interface is the port. `BrowserClientProvider` and `AdminClientProvider` are the adapters. `BaseDatabase` (and all classes extending it) depend only on the port — never on Firebase directly.

> **Note:** `AdminClientProvider` is intentionally not re-exported from the shared package's main barrel. Import it directly with a relative path (`../../shared/src/providers/AdminClientProvider`) to prevent firebase-admin from bundling into browser builds.

## 3. `defineCacheStore` Guide

`defineCacheStore<T>()` creates a Pinia store that lazily loads data from Firestore and caches it in localStorage. It is the dominant state management pattern in this codebase.

| Reload Policy | Behavior | When to use |
|---|---|---|
| `'once'` (default) | Returns cache immediately; refreshes in background **once** per session | Most data: user profile, settings, lists that don't change frequently |
| `'never'` | Returns cache immediately; **never** background-refreshes | Immutable reference data (e.g. country list) |
| `'always'` | Returns cache immediately; **always** background-refreshes | Data that changes frequently and must stay fresh |
| `blocking=true` | **Awaits** fresh data before resolving; ignores reload policy | Router guards that need fresh auth/profile before deciding redirect |

**Example — auth store guard (blocking=true):**
```typescript
// In router beforeEach — must block until we know if user is authenticated
await authStore.loadUser(); // blocking=true internally
```

**Example — dashboard data (blocking=false, 'once'):**
```typescript
// In component setup — show cached data immediately, refresh in background
onMounted(() => dashboardStore.loadAndUpdateCache(false, 'once'));
```

Use `yarn scaffold → Entity` to generate a model, database class, and matching cache store in one step.

## 4. Adding a New Entity

`yarn scaffold → Entity` does all four steps automatically. The manual steps are:

### Step 1 — Create the model
```typescript
// packages/shared/src/models/Post.ts
import type { Model } from './models';

export interface Post extends Model {
  title: string;
  body: string;
  authorId: string;
}
```

### Step 2 — Create the database class
```typescript
// packages/shared/src/db/PostDatabase.ts
import type { Post } from '../models/Post';
import { BaseDatabase } from './BaseDatabase';

export class PostDatabase extends BaseDatabase<Post> {
  collectionName() { return 'posts'; }

  async listByAuthor(authorId: string): Promise<Post[]> {
    return this.list((qb) => qb.where('authorId', '==', authorId));
  }
}
```

### Step 3 — Create the cache store
```typescript
// packages/shared/src/stores/PostStore.ts
import { defineArrayCacheStore } from './cache';
import type { Post } from '../models/Post';

export const usePostStore = defineArrayCacheStore<Post>(
  'posts',
  [],
  async () => {
    // const db = new PostDatabase({ provider: getClientProvider() });
    // return db.listAll();
    return [];
  },
);
```

### Step 4 — Wire the DB helper in your app
```typescript
// packages/app/src/helpers/db/posts.ts
import { getClientProvider } from './index';
import { PostDatabase } from '@shared/db/PostDatabase';

export async function getPosts(): Promise<Post[]> {
  return new PostDatabase({ provider: getClientProvider() }).listAll();
}
```

## 5. Subcollection Pattern (ChildDatabase)

For Firestore subcollections (e.g. `posts/{postId}/comments`):

```typescript
// packages/shared/src/db/CommentDatabase.ts
import { ChildDatabase } from './ChildDatabase';
import type { Comment } from '../models/Comment';
import type { PostDatabase } from './PostDatabase';

export class CommentDatabase extends ChildDatabase<Comment, PostDatabase> {
  collectionName() { return 'comments'; }
}

// Usage — Firestore path becomes: posts/<postId>/comments
const postDb = new PostDatabase({ provider: getClientProvider() });
const commentDb = new CommentDatabase({
  provider: getClientProvider(),
  parentId: postId,
  parentDb: postDb,
});
```

`ChildDatabase` calls `this.provider.setParentPath('posts/<postId>')` in its constructor, so every subsequent query scopes automatically to the subcollection.

## 6. Swapping the Backend

```bash
yarn scaffold → Switch adapter → choose cloud-functions / express / bun
```

This rewrites `src/index.ts` (top + bottom), updates `package.json` deps, and updates `build.mjs` — the registered callables and routes in the middle are untouched.

**What changes per adapter:**

| | Cloud Functions | Express | Bun/Hono |
|---|---|---|---|
| Deploy | `firebase deploy --only functions` | Docker / Railway / Render | Fly.io / VPS with Bun |
| Dev | `firebase emulators:start` | `yarn <name>:dev` (tsx watch) | `yarn <name>:dev` (bun --watch) |
| Auth init | Automatic (ADC) | `initAdmin()` | `initAdmin()` |
| HTTP framework | Firebase Functions | Express + cors | Hono |
| Scheduling | Cloud Scheduler (automatic) | `GET /__scheduled/<name>` | `GET /__scheduled/<name>` |

**Service account for Express / Bun** — set one of these env vars before `initAdmin()`:
```bash
SERVICE_ACCOUNT_JSON='{"type":"service_account",...}'  # inline JSON (secrets manager)
SERVICE_ACCOUNT_PATH=/path/to/service-account.json     # file path
GOOGLE_APPLICATION_CREDENTIALS=/path/to/sa.json        # ADC standard var
# Or: run in Cloud Run / GKE — ADC is automatic, no var needed
```

## 7. Swapping the UI Framework

```bash
yarn scaffold → Switch adapter → Frontend package → choose vuetify / tailwind / none
```

The Vue app only calls `app.use(uiPlugin)` in `main.ts`. It never imports Vuetify or Tailwind CSS directly. All Vuetify-specific component usage lives only in view files, which the scaffold regenerates when you switch.

**Dark mode:** `useTheme()` from `app/src/composables/useTheme.ts` — uses Vuetify's `useTheme()` under the hood, toggle with `useDarkMode().toggle()`.

## 8. Backend Auth Middleware

All auth helpers live in `packages/shared/src/helpers/backend.ts`:

```typescript
// withAuth — most common: requires auth + catches ApiError
adapter.registerCallable('getProfile', (_data, ctx) =>
  withAuth(ctx, async (uid) => {
    return new UserDatabase({ provider: new AdminClientProvider({ context: { auth: { uid } } }) }).get(uid);
  })
);

// requireAdmin — checks token.admin === true (set via custom claims)
adapter.registerCallable('approveUser', (data, ctx) =>
  withErrorHandling(async () => {
    requireAdmin(ctx);
    // ...
  })
);

// Errors thrown in handlers are caught by withErrorHandling and returned as:
// { code: 401, message: "Not authenticated" }
// The frontend createCaller re-throws these as ApiError instances.
```

| Helper | What it does |
|---|---|
| `withAuth(ctx, fn)` | Asserts auth exists + runs `fn(uid)` + catches `ApiError` |
| `requireAuth(ctx)` | Throws `ApiError(401)` if no auth token |
| `requireAdmin(ctx)` | Throws `ApiError(403)` if `token.admin !== true` |
| `withErrorHandling(fn)` | Catches `ApiError`, returns `{ code, message }` instead of crashing |

## 9. Notification / Toast System

```typescript
import { useNotificationStore } from '@/stores/notification';

const notify = useNotificationStore();
notify.success('Profile saved');
notify.error('Something went wrong');
notify.info('Processing...');
notify.warn('Session expires soon');

// Or with custom timeout (ms):
notify.push('Done!', 'success', 8000);
```

Toasts auto-dismiss after 4 seconds by default. The `v-snackbar` loop in `App.vue` renders them stacked in the bottom-right corner.

## 10. Storage Patterns

**Simple upload (small files < 5 MB):**
```typescript
const storage = new FirebaseStorageAdapter(firebaseApp);
const url = await storage.upload('avatars/uid.jpg', file, { contentType: 'image/jpeg' });
```

**Resumable upload with progress (large files):**
```typescript
const task = storage.uploadResumable('videos/uid.mp4', file, {
  onProgress: ({ bytesTransferred, totalBytes }) => {
    progress.value = Math.round(bytesTransferred / totalBytes * 100);
  },
});
// task.pause() / task.resume() / task.cancel()
const url = await task.result;
```

**Presigned URL (server-side — no file bytes through your server):**
```typescript
// Server callable — generates a signed URL, returns it to the browser
adapter.registerCallable('getUploadUrl', (data: { path: string; contentType: string }, ctx) =>
  withAuth(ctx, async () => {
    const storage = new AdminStorageAdapter();
    return { url: await storage.getSignedUploadUrl(data.path, data.contentType) };
  })
);

// Browser — uploads directly to GCS with a PUT request
const { url } = await getUploadUrl({ path: 'avatars/uid.jpg', contentType: 'image/jpeg' });
await fetch(url, { method: 'PUT', body: file, headers: { 'Content-Type': 'image/jpeg' } });
```

## 11. AI Integration Pattern

AI capabilities follow the same ports-and-adapters pattern as everything else. The `AiPort`, `ImageGenerationPort`, and `VideoGenerationPort` are defined in `packages/shared/src/ports/`. Adapters in `packages/adapters/ai/`, `image/`, and `video/` implement them.

**All three AI adapters support VLM (Vision Language Model)** — pass images alongside text:
```typescript
const ai = new AnthropicAdapter({ apiKey: process.env.ANTHROPIC_API_KEY! });

const reply = await ai.chat([{
  role: 'user',
  content: [
    { type: 'image', image: 'https://example.com/chart.png' },
    { type: 'text', text: 'Explain this chart.' },
  ],
}]);
```

Images can be passed as HTTP URLs, base64 strings, or `Uint8Array` bytes — the adapter handles the SDK-specific encoding internally.

**Image generation** — three adapters covering different trade-offs:

| Adapter | API | Cost | Latency | Notes |
|---|---|---|---|---|
| `OpenAIImageAdapter` | DALL-E 3/2 | Pay-per-image | ~5–15s | Returns URL |
| `HiggsFieldImageAdapter` | Higgsfield | Pay-per-image | ~5–30s | Async polling; also supports `startJob()`/`pollJob()` |
| `CloudflareImageWorkerAdapter` | Self-hosted CF Worker | Free (CF Workers free tier) | ~2–10s | Always returns base64 PNG, no URL |

**Cloudflare Image Worker** is a self-hosted proxy to Cloudflare Workers AI — deploy your own instance from [dotusmanali/Cloudflare-Image-Worker](https://github.com/dotusmanali/Cloudflare-Image-Worker). No external API costs beyond Cloudflare's generous free tier.

**Video generation** — Higgsfield supports four models with different style/quality trade-offs:

| Model | Style | Duration |
|---|---|---|
| `seadream` | Cinematic, dreamlike | 3–6s |
| `kling` | Realistic | 5–10s |
| `nano` | Fast, lightweight | 3–5s |
| `banana` | Stylized/animated | 3–6s |

**The Mastra agent** (`packages/agent`) wires all of this together into a conversational assistant. When `imageGenerator` or `videoGenerator` is provided to `createMastraInstance`, the agent gains `generateImage` and `generateVideo` tools automatically — no prompt engineering needed. See [`packages/agent/README.md`](packages/agent/README.md) for full setup.

## 12. Vercel Deployment Pattern

The `packages/vercel` package is a Vercel Serverless deployment of the same Express backend. It is the exact same handler code as `packages/functions` — only the adapter initialization and export differ.

**What stays identical:**
- All `registerCallable()` / `registerRoute()` / `registerScheduled()` calls
- Business logic, auth middleware, DB access

**What changes vs Cloud Functions:**

| | Cloud Functions | Vercel |
|---|---|---|
| firebase-admin init | `admin.initializeApp()` (ADC automatic) | `initAdmin()` (reads `SERVICE_ACCOUNT_JSON`) |
| Export | `export = adapter.getExports()` | `export default adapter.getApp()` |
| Routing | Firebase SDK handles routing | `vercel.json` catch-all rewrite |
| Scheduling | Cloud Scheduler (automatic) | Vercel Cron Jobs (manual config in `vercel.json`) |

**Monorepo Vercel setup** — you need two Vercel projects from the same GitHub repo:

| Project | Root Directory | Purpose |
|---|---|---|
| `your-app` | `packages/app` | Vue frontend |
| `your-api` | `packages/vercel` | Backend API |

Vercel detects the monorepo automatically and installs dependencies from the workspace root. See [`packages/vercel/README.md`](packages/vercel/README.md) for the complete deployment guide.

## 13. Monorepo Conventions

All packages live in the root Yarn workspace. Cross-package imports use esbuild aliases at build time — never relative paths that cross package boundaries (except for server-only submodules like `AdminClientProvider` and `initAdmin`).

| Package | Type | Notes |
|---|---|---|
| `shared` | ESM library | Depended on by all packages |
| `app` | ESM SPA | Vite build, imports via `@shared/*` alias |
| `functions` | CommonJS | Node 22, firebase-admin, esbuild bundle |
| `vercel` | ESM | `moduleResolution: bundler` in tsconfig; Vercel handles bundling |
| `adapters/backend/*` | ESM workspace packages | Formal `package.json`, type-checked |
| `adapters/ai|image|video|vector|cache/*` | ESM template files | Loose `.ts` files, import via relative path |

**esbuild alias pattern** (in each package's `build.mjs`):
```js
alias: {
  '@pyrestack/shared': resolve(__dirname, '../shared/src/index.ts'),
  '@pyrestack/adapter-cloud-functions': resolve(__dirname, '../adapters/backend/cloud-functions/src/CloudFunctionsAdapter.ts'),
}
```

This means subpath imports like `@pyrestack/shared/src/providers/AdminClientProvider` break esbuild (it tries to append the suffix to the resolved file path). Use a relative path instead: `../../shared/src/providers/AdminClientProvider`.
