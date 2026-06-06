# Infrastructure Guide

## Project Structure

```
pyrestack/
├── packages/
│   ├── app/                          # Main Vue 3 frontend
│   │   └── src/
│   │       ├── helpers/
│   │       │   ├── firebase.ts       # Firebase SDK init + emulator wiring
│   │       │   └── db/               # Thin wrappers: provider → database class
│   │       ├── router/index.ts       # Vue Router + auth/profile guards
│   │       ├── stores/               # App-level Pinia stores
│   │       └── views/                # Vue page components
│   │
│   ├── functions/                    # Cloud Functions backend (default)
│   │   ├── src/index.ts              # registerCallable / registerRoute / registerScheduled
│   │   └── build.mjs                 # esbuild bundle script
│   │
│   ├── vercel/                       # Vercel Serverless backend (alternative)
│   │   ├── api/index.ts              # Same handler registrations as functions/
│   │   └── vercel.json               # Catch-all rewrite + 60s function timeout
│   │
│   ├── agent/                        # Mastra AI agent workspace
│   │   └── src/
│   │       ├── mastra.ts             # createMastraInstance / createMastraFromEnv
│   │       ├── agents/               # assistant.agent.ts
│   │       ├── tools/                # datetime, knowledge, image, video tools
│   │       └── workflows/            # research.workflow.ts
│   │
│   ├── shared/                       # Shared models, db classes, stores, ports
│   │   └── src/
│   │       ├── models/               # Data model interfaces (extend Model)
│   │       ├── db/                   # BaseDatabase, ChildDatabase, VectorDatabase
│   │       ├── stores/               # Cache stores (defineCacheStore family)
│   │       ├── ports/                # BackendPort, DatabaseProviderPort, AuthPort,
│   │       │                         # StoragePort, AiPort, ImageGenerationPort,
│   │       │                         # VideoGenerationPort, VectorProviderPort, CachePort
│   │       ├── helpers/              # backend.ts, api.ts, initAdmin.ts, validation.ts
│   │       └── providers/            # BrowserClientProvider, AdminClientProvider
│   │
│   └── adapters/
│       ├── backend/
│       │   ├── cloud-functions/      # CloudFunctionsAdapter
│       │   ├── express/              # ExpressAdapter (Node + Express + cors)
│       │   └── bun/                  # BunAdapter (Bun runtime + Hono)
│       ├── ai/                       # AnthropicAdapter, OpenAIAdapter, GeminiAdapter
│       │                             # All VLM-capable (text + image input)
│       ├── image/                    # OpenAIImageAdapter (DALL-E 3/2)
│       │                             # HiggsFieldImageAdapter (async polling)
│       │                             # CloudflareImageWorkerAdapter (self-hosted)
│       ├── video/                    # HiggsFieldAdapter (Seadream/Kling/Nano/Banana)
│       ├── vector/                   # AdminVectorProvider (server-side search)
│       │                             # BrowserVectorProvider (write-only)
│       ├── cache/                    # NativeRedisCacheAdapter, UpstashRedisCacheAdapter
│       ├── auth/                     # FirebaseAuthAdapter
│       ├── storage/                  # FirebaseStorageAdapter (browser)
│       │                             # AdminStorageAdapter (presigned URLs)
│       └── ui/                       # Vuetify, Tailwind UI adapters
│
├── scripts/
│   └── scaffold.ts                   # Interactive code generator
├── firebase.json
└── package.json                      # Root workspace + scripts
```

### Directory conventions

| Path | Purpose |
|------|---------|
| `packages/shared/src/models/` | Data model interfaces — all extend `Model` from `models.ts` |
| `packages/shared/src/db/` | Database classes — extend `BaseDatabase` or `ChildDatabase` |
| `packages/shared/src/ports/` | Port interfaces — one file per capability domain |
| `packages/shared/src/stores/` | Cache stores built with `defineCacheStore` / `defineArrayCacheStore` / `defineObjectCacheStore` |
| `packages/adapters/ai/` | Loose `.ts` adapter files (scaffold templates) — no separate build step |
| `packages/adapters/image/` | Image generation adapter templates |
| `packages/adapters/video/` | Video generation adapter templates |
| `packages/adapters/vector/` | Vector search adapter templates |
| `packages/app/src/views/` | Vue page components (one file per route) |
| `packages/app/src/stores/` | App-level Pinia stores (auth, notifications) |
| `packages/app/src/helpers/db/` | Thin wrappers that wire `BrowserClientProvider` to a database class |

> **Note on loose adapter files**: The adapters in `packages/adapters/ai/`, `image/`, `video/`, `vector/`, and `cache/` are standalone `.ts` template files — not workspace packages. They have no `package.json` or build step of their own. Import them with relative paths from your `functions/` or `vercel/` package.

---

## Adding a New Frontend Package

Use `yarn scaffold` to add a second Vue app alongside `packages/app` (e.g. an admin panel, coach portal, or reporting dashboard).

```bash
yarn scaffold
# Choose: Frontend package — new Vue app
# Enter package name: admin
# Choose UI framework: vuetify | tailwind | none
```

### What gets generated

```
packages/admin/
├── package.json              # @pyrestack/admin
├── tsconfig.json
├── vite.config.ts            # aliases: @ → ./src, @shared → ../shared/src
├── index.html
├── env.d.ts
├── .env.example
└── src/
    ├── main.ts
    ├── App.vue
    ├── bootstrap/
    │   └── setupAdapters.ts
    ├── helpers/
    │   ├── firebase.ts
    │   └── db/
    │       ├── index.ts      # getClientProvider() → BrowserClientProvider
    │       └── users.ts
    ├── router/index.ts
    ├── stores/
    │   └── auth.ts
    └── views/
        ├── SignInView.vue
        ├── OnboardingView.vue
        ├── DashboardView.vue
        └── NotFoundView.vue
```

### What gets updated in root files

| File | Change |
|------|--------|
| `package.json` | Adds `packages/admin` to `workspaces`, adds `dev:admin` and `build:admin` scripts |
| `tsconfig.json` | Adds `./packages/admin` to `references` |
| `firebase.json` | Adds `admin` as a hosting target in `hosting[]` |

### Next steps after scaffolding

```bash
yarn install
cp packages/admin/.env.example packages/admin/.env.local
yarn dev:admin
```

---

## Adding a New Backend Package

Use `yarn scaffold` to add a new independent API codebase (useful for separate concerns like `notifications`, `ai`, `reports`).

```bash
yarn scaffold
# Choose: Backend package — new API codebase
# Enter package name: notifications
# Choose backend: cloud-functions | express | bun
```

### What gets generated (Cloud Functions example)

```
packages/notifications/
├── package.json       # firebase-admin, firebase-functions, esbuild
├── tsconfig.json
├── build.mjs          # esbuild bundle script with @pyrestack/shared alias
└── src/
    └── index.ts       # CloudFunctionsAdapter with a starter ping callable
```

### What gets generated (Express or Bun)

```
packages/notifications/
├── package.json       # firebase-admin, express/hono, adapter dep, tsx/bun types
├── build.mjs
└── src/
    └── index.ts       # initAdmin() + ExpressAdapter or BunAdapter + starter callable
```

### What gets updated in root files

| File | Change |
|------|--------|
| `package.json` | Adds workspace, `notifications:dev`, `notifications:build` scripts |
| `firebase.json` | (Cloud Functions only) Adds `notifications` codebase to `functions[]` |

---

## Adding a New Entity (Firestore Model)

```bash
yarn scaffold
# Choose: Entity — new Firestore collection
# Enter entity name: post
# Enter fields: title, body, status
# Collection type: Top-level collection | Subcollection
# Firestore collection name: (default: posts)
```

### What gets generated

**`packages/shared/src/models/Post.ts`**
```ts
import type { Model } from './models';

export interface Post extends Model {
  title: string;
  body: string;
  status: string;
}
```

The `Model` base type provides: `id`, `createdAt`, `createdById`, `updatedAt`, `updatedById`, `isDeleted`, `deletedAt`, `deletedById`.

**`packages/shared/src/db/PostDatabase.ts`**
```ts
import type { Post } from '../models/Post';
import { BaseDatabase } from './BaseDatabase';
import type { DatabaseOptions } from './BaseDatabase';

export class PostDatabase extends BaseDatabase<Post> {
  constructor(options: DatabaseOptions) { super(options); }
  collectionName(): string { return 'posts'; }
}
```

**`packages/shared/src/stores/PostStore.ts`**
```ts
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

`BaseDatabase` provides: `get`, `create`, `update`, `delete` (soft), `hardDelete`, `list`, `count`, `watch`, `watchOne`, `increment`.

---

## Adding a Firestore Subcollection Entity

For entities that live under a parent document (e.g. `posts/{postId}/comments`), choose **Subcollection** during entity scaffolding.

```bash
yarn scaffold
# Entity name: comment
# Fields: body, authorId
# Collection type: Subcollection
# Parent entity name: post
```

**`packages/shared/src/db/CommentDatabase.ts`**
```ts
import type { Comment } from '../models/Comment';
import { ChildDatabase } from './ChildDatabase';
import { PostDatabase } from './PostDatabase';

export class CommentDatabase extends ChildDatabase<Comment, PostDatabase> {
  collectionName(): string { return 'comments'; }
}
```

Usage:
```ts
const commentDb = new CommentDatabase({
  provider: getClientProvider(),
  parentId: 'post-abc-123',   // Firestore path: posts/post-abc-123/comments
  parentDb: new PostDatabase({ provider: getClientProvider() }),
});
const comments = await commentDb.list();
```

---

## Switching a Backend Adapter

```bash
yarn scaffold
# Choose: Switch adapter → Backend package — change runtime adapter
# Select package: functions
# Switch to: express | bun
```

| | Changes | Stays the same |
|-|---------|---------------|
| `src/index.ts` | Import block (top) + export/start line (bottom) | All `registerCallable` / `registerRoute` calls |
| `package.json` | Adapter dep, runtime deps, devDeps, scripts, `type` | `firebase-admin` dep, TypeScript |
| `build.mjs` | `format` (`cjs`↔`esm`), `external` list, `alias` map | Entry point, output file |
| `firebase.json` | `functions[]` codebase entry added/removed | Hosting config |

---

## Cache Stores (`defineCacheStore` family)

### `defineCacheStore<T>` — single-value cache

```ts
export const useSettingsStore = defineCacheStore<AppSettings>(
  'settings',
  defaultSettings,
  async () => db.getSettings(),
  (data) => !data.initialized,
);
```

### `defineArrayCacheStore<T>` — array cache

```ts
export const usePostStore = defineArrayCacheStore<Post>(
  'posts',
  [],
  async () => db.list(),
);
```

### `defineObjectCacheStore<T>` — key-partitioned cache

```ts
export const useUserProfileStore = defineObjectCacheStore<User>(
  'user-profiles',
  {},
  async (uid) => db.get(uid),
);

const store = useUserProfileStore();
const profile = await store.loadAndUpdateCache('user-123');
```

### Reload policies

| Policy | Behaviour |
|--------|-----------|
| `'once'` (default) | Background refresh the first time after app load |
| `'never'` | Never background-refresh; return cache as-is |
| `'always'` | Always background-refresh after returning cached value |

---

## Monorepo Workspace Rules

- Every package under `packages/` must be listed in the root `package.json` `workspaces` array.
- TypeScript project references: every package must appear in root `tsconfig.json` `references`.
- Cross-package imports use workspace aliases, not relative `../` paths in source.

### esbuild alias pattern

Because esbuild bundles everything into a single file, package-name imports for local adapters must be aliased to their source `.ts` file:

```js
// packages/functions/build.mjs
alias: {
  '@pyrestack/adapter-cloud-functions':
    resolve(__dirname, '../adapters/backend/cloud-functions/src/CloudFunctionsAdapter.ts'),
  '@pyrestack/shared':
    resolve(__dirname, '../shared/src/index.ts'),
},
```

**Important**: Do not use subpath imports like `@pyrestack/shared/src/helpers/initAdmin` in esbuild-bundled packages — use relative paths instead:

```ts
// Correct
import { initAdmin } from '../../shared/src/helpers/initAdmin';

// Wrong — breaks esbuild alias resolution
import { initAdmin } from '@pyrestack/shared/src/helpers/initAdmin';
```

---

## Deploying Multiple Frontend Apps

When you scaffold additional frontend packages, `firebase.json` is automatically converted to a multi-site hosting configuration.

```json
{
  "hosting": [
    {
      "target": "app",
      "public": "packages/app/dist",
      "rewrites": [{ "source": "**", "destination": "/index.html" }]
    },
    {
      "target": "admin",
      "public": "packages/admin/dist",
      "rewrites": [{ "source": "**", "destination": "/index.html" }]
    }
  ]
}
```

```bash
# Link targets to Firebase Hosting sites
firebase target:apply hosting app   my-project-app
firebase target:apply hosting admin my-project-admin

# Build and deploy
yarn build && yarn build:admin
firebase deploy --only hosting
```

---

## Full Scaffold Flow Reference

```mermaid
graph TD
    S[yarn scaffold] --> A{What to scaffold?}
    A -->|Frontend package| FE[packages/name/ Vue app]
    A -->|Backend package| BE[packages/name/ API]
    A -->|Entity| EN[shared model + db + store]
    A -->|Switch adapter| SW{Backend or Frontend?}

    FE --> FE1[package.json, vite.config, main.ts,\nrouter, views, stores, helpers]
    FE --> FE2[Updates: package.json workspaces,\ntsconfig.json refs, firebase.json hosting]

    BE --> BE1{Runtime?}
    BE1 -->|cloud-functions| CF[CloudFunctionsAdapter index.ts\n+ firebase.json codebase entry]
    BE1 -->|express| EX[ExpressAdapter + initAdmin\n+ tsx dev script]
    BE1 -->|bun| BN[BunAdapter + initAdmin\n+ bun --watch dev script]

    EN --> EN1[models/Name.ts]
    EN --> EN2[db/NameDatabase.ts]
    EN --> EN3[stores/NameStore.ts]
    EN --> EN4[Updates: models/index.ts,\ndb/index.ts, stores/index.ts]

    SW -->|Backend| SWB[Rewrites index.ts top+bottom\nUpdates package.json deps\nUpdates build.mjs\nUpdates firebase.json]
    SW -->|Frontend| SWF[Rewrites setupAdapters.ts\nUpdates App.vue\nUpdates package.json deps\nUpdates vite.config.ts]
```
