# Infrastructure Guide

## Project Structure

```
vue-firebase-express/
├── packages/
│   ├── app/                          # Main Vue 3 frontend
│   │   └── src/
│   │       ├── helpers/
│   │       │   ├── firebase.ts       # Firebase SDK init + emulator wiring
│   │       │   └── db/               # Thin wrappers: provider → database class
│   │       ├── router/index.ts       # Vue Router + auth/profile guards
│   │       ├── stores/               # App-level Pinia stores
│   │       └── views/                # Vue page components
│   ├── functions/                    # Cloud Functions backend (default)
│   │   └── src/index.ts
│   ├── shared/                       # Shared models, db classes, stores, ports
│   │   └── src/
│   │       ├── models/               # Data model interfaces (extend Model)
│   │       ├── db/                   # Database classes (BaseDatabase, ChildDatabase)
│   │       ├── stores/               # Cache stores (defineCacheStore family)
│   │       ├── ports/                # Interface definitions (BackendPort, etc.)
│   │       ├── helpers/              # backend.ts, api.ts, initAdmin.ts
│   │       └── providers/            # BrowserClientProvider, AdminClientProvider
│   └── adapters/
│       ├── backend/
│       │   ├── cloud-functions/      # CloudFunctionsAdapter
│       │   ├── express/              # ExpressAdapter
│       │   └── bun/                  # BunAdapter (Hono)
│       ├── auth/                     # FirebaseAuthAdapter
│       ├── storage/                  # FirebaseStorageAdapter (browser)
│       └── ui/                       # Vuetify, Tailwind UI adapters
├── scripts/
│   └── scaffold.ts                   # Interactive code generator
├── firebase.json
└── package.json                      # Root workspace + scripts
```

### Directory conventions

| Path | Purpose |
|------|---------|
| `packages/shared/src/models/` | Data model interfaces — all extend `Model` from `models.ts` |
| `packages/shared/src/db/` | Database classes — all extend `BaseDatabase` or `ChildDatabase` |
| `packages/shared/src/stores/` | Cache stores built with `defineCacheStore` / `defineArrayCacheStore` / `defineObjectCacheStore` |
| `packages/app/src/views/` | Vue page components (one file per route) |
| `packages/app/src/stores/` | App-level Pinia stores (auth, notifications) |
| `packages/app/src/helpers/db/` | Thin wrapper functions that wire `BrowserClientProvider` to a database class |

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
├── package.json              # @vue-firebase-express/admin
├── tsconfig.json             # extends @vue/tsconfig/tsconfig.dom.json
├── vite.config.ts            # aliases: @ → ./src, @shared → ../shared/src
├── index.html
├── env.d.ts                  # ImportMetaEnv type declarations
├── .env.example
└── src/
    ├── main.ts               # Bootstrap: Pinia, Firebase auth state, router, UI plugin
    ├── App.vue
    ├── bootstrap/
    │   └── setupAdapters.ts  # Creates and configures the UI framework plugin
    ├── helpers/
    │   ├── firebase.ts       # Firebase init + emulator wiring
    │   └── db/
    │       ├── index.ts      # getClientProvider() → BrowserClientProvider
    │       └── users.ts      # getUser(), updateUser() wrappers
    ├── router/index.ts       # Auth guard + profile guard
    ├── stores/
    │   └── auth.ts           # Copied from packages/app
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
├── build.mjs          # esbuild bundle script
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

### Dev workflow after scaffolding

```bash
yarn install

# Cloud Functions
yarn notifications:build
firebase emulators:start --project demo-project

# Express
yarn notifications:dev           # tsx watch src/index.ts

# Bun
bun packages/notifications/src/index.ts
```

---

## Adding a New Entity (Firestore Model)

The entity scaffold generates the full stack for a new Firestore collection: model interface, database class, and Pinia cache store.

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

The `Model` base type provides: `id`, `createdAt`, `createdById`, `createdBy`, `updatedAt`, `updatedById`, `updatedBy`, `isDeleted`, `deletedAt`, `deletedById`, `deletedBy`.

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

### What gets updated in shared index files

- `packages/shared/src/models/index.ts` — `export type { Post } from './Post';`
- `packages/shared/src/db/index.ts` — `export { PostDatabase } from './PostDatabase';`
- `packages/shared/src/stores/index.ts` — `export { usePostStore } from './PostStore';`

### Using the generated database class

```ts
// Frontend (via BrowserClientProvider)
import { PostDatabase } from '@shared/db/PostDatabase';
import { getClientProvider } from '@/helpers/db';

const db = new PostDatabase({ provider: getClientProvider() });
const post = await db.get('post-id-123');
const allPosts = await db.list((qb) => qb.where('isDeleted', '==', false));

// Server-side (via AdminClientProvider)
import { PostDatabase } from '../../shared/src/db/PostDatabase';
import { AdminClientProvider } from '../../shared/src/providers/AdminClientProvider';

const db = new PostDatabase({
  provider: new AdminClientProvider({ context: { auth: { uid } } }),
});
```

`BaseDatabase` provides out of the box: `get`, `create`, `update`, `delete` (soft), `hardDelete`, `list`, `count`, `watch`, `watchOne`, `increment`.

---

## Adding a Firestore Subcollection Entity

For entities that live under a parent document (e.g. `posts/{postId}/comments`), choose **Subcollection** during entity scaffolding.

```bash
yarn scaffold
# Entity name: comment
# Fields: body, authorId
# Collection type: Subcollection (child of another)
# Parent entity name: post
# Firestore collection name: (default: comments)
```

### What gets generated

**`packages/shared/src/db/CommentDatabase.ts`**
```ts
import type { Comment } from '../models/Comment';
import { ChildDatabase } from './ChildDatabase';
import type { ChildDatabaseOptions } from './ChildDatabase';
import { PostDatabase } from './PostDatabase';

export class CommentDatabase extends ChildDatabase<Comment, PostDatabase> {
  collectionName(): string { return 'comments'; }
}

export type CommentDatabaseOptions = ChildDatabaseOptions<PostDatabase>;
```

`ChildDatabase` calls `this.provider.setParentPath('posts/<parentId>')` in its constructor, so all queries are automatically scoped to `posts/{postId}/comments`.

### Using a subcollection database class

Always supply `parentId` and `parentDb` when constructing:

```ts
const postDb = new PostDatabase({ provider: getClientProvider() });
const commentDb = new CommentDatabase({
  provider: getClientProvider(),
  parentId: 'post-abc-123',   // Firestore path: posts/post-abc-123/comments
  parentDb: postDb,
});

const comments = await commentDb.list();
await commentDb.create({ body: 'Great post!', authorId: uid });
```

The Firestore path is automatically: `posts/post-abc-123/comments`.

### Subcollection store pattern

The generated store uses a comment stub — wire it up with the `parentId` before calling:

```ts
// In a component or Pinia action, build the db scoped to the parent
const comments = await new CommentDatabase({
  provider: getClientProvider(),
  parentId: currentPostId,
  parentDb: new PostDatabase({ provider: getClientProvider() }),
}).list();
```

For per-parent caching, use `defineObjectCacheStore` keyed by `parentId`:

```ts
import { defineObjectCacheStore } from '@shared/stores/cache';

export const useCommentStore = defineObjectCacheStore<Comment[]>(
  'comments',
  {},
  async (postId) => {
    const db = new CommentDatabase({
      provider: getClientProvider(),
      parentId: postId,
      parentDb: new PostDatabase({ provider: getClientProvider() }),
    });
    return db.list();
  },
);

// Usage
const commentStore = useCommentStore();
const comments = await commentStore.loadAndUpdateCache('post-abc-123');
```

---

## Switching a Backend Adapter

```bash
yarn scaffold
# Choose: Switch adapter → Backend package — change runtime adapter
# Select package: functions
# Current adapter: cloud-functions
# Switch to: express | bun
```

### What changes vs. what stays the same

| | Changes | Stays the same |
|-|---------|---------------|
| `src/index.ts` | Import block (top) + export/start line (bottom) | All `registerCallable` / `registerRoute` / `registerScheduled` calls |
| `package.json` | Adapter dep, runtime deps (express/cors/hono), devDeps, scripts, `type` | `firebase-admin` dep, TypeScript dep |
| `build.mjs` | `format` (`cjs`↔`esm`), `external` list, `alias` map | Entry point, output file |
| `firebase.json` | `functions[]` codebase entry added/removed | Hosting config |

After switching, run:

```bash
yarn install
```

---

## Cache Stores (`defineCacheStore` family)

All data stores in `packages/shared/src/stores/` use the cache store factories from `cache.ts`. These provide lazy loading, `localStorage` persistence, and reload policies.

### `defineCacheStore<T>` — single-value cache

```ts
import { defineCacheStore } from '@shared/stores/cache';

export const useSettingsStore = defineCacheStore<AppSettings>(
  'settings',           // store id + localStorage key
  defaultSettings,      // initial value
  async () => db.getSettings(),  // fetch function
  (data) => !data.initialized,   // isEmpty predicate
);

const store = useSettingsStore();
// blocking=true: awaits fresh data (use in router guards)
// blocking=false (default): returns cached value, refreshes in background
const settings = await store.loadAndUpdateCache(true);
```

### `defineArrayCacheStore<T>` — array cache

Convenience wrapper with `isEmpty` pre-wired to check `array.length === 0`.

```ts
export const usePostStore = defineArrayCacheStore<Post>(
  'posts',
  [],
  async () => db.list(),
);
```

### `defineObjectCacheStore<T>` — key-partitioned cache

For per-key caches (e.g. per-user or per-parent entity). The `loadAndUpdateCache` signature takes a `key` as first argument.

```ts
export const useUserProfileStore = defineObjectCacheStore<User>(
  'user-profiles',
  {},
  async (uid) => db.get(uid),
);

const store = useUserProfileStore();
const profile = await store.loadAndUpdateCache('user-123');
// or: store.getItem('user-123') for synchronous access
```

### Reload policies

| Policy | Behaviour |
|--------|-----------|
| `'once'` (default) | Background refresh the first time after app load (`state.finished === false`) |
| `'never'` | Never background-refresh; return cache as-is |
| `'always'` | Always background-refresh after returning the cached value |

---

## Monorepo Workspace Rules

- Every package under `packages/` must be listed in the root `package.json` `workspaces` array. The scaffold does this automatically.
- TypeScript project references: every package must appear in root `tsconfig.json` `references`. The scaffold does this automatically.
- Cross-package imports use **workspace aliases**, not relative `../` paths in source:
  - `@shared/*` → resolves to `../shared/src/*` via `vite.config.ts` and `tsconfig.json` `paths`
  - `@vue-firebase-express/adapter-*` → resolved by esbuild `alias` in `build.mjs` at build time

### esbuild alias pattern

Because esbuild bundles everything into a single file, package-name imports for local adapters must be aliased to their source `.ts` file:

```js
// packages/functions/build.mjs
alias: {
  '@vue-firebase-express/adapter-cloud-functions':
    resolve(__dirname, '../adapters/backend/cloud-functions/src/CloudFunctionsAdapter.ts'),
  '@vue-firebase-express/shared':
    resolve(__dirname, '../shared/src/index.ts'),
},
```

**Important**: Do not use subpath imports like `@vue-firebase-express/shared/src/helpers/initAdmin` in code that goes through esbuild — the alias maps the package name to a single entry file. Use relative paths instead:

```ts
// Correct (relative path, works with esbuild alias)
import { initAdmin } from '../../shared/src/helpers/initAdmin';

// Wrong (subpath — breaks the alias resolution)
import { initAdmin } from '@vue-firebase-express/shared/src/helpers/initAdmin';
```

---

## Deploying Multiple Frontend Apps

When you scaffold additional frontend packages, `firebase.json` is automatically converted to a multi-site hosting configuration.

### firebase.json after adding `admin` package

```json
{
  "hosting": [
    {
      "target": "app",
      "public": "packages/app/dist",
      "ignore": ["firebase.json", "**/.*", "**/node_modules/**"],
      "rewrites": [{ "source": "**", "destination": "/index.html" }]
    },
    {
      "target": "admin",
      "public": "packages/admin/dist",
      "ignore": ["firebase.json", "**/.*", "**/node_modules/**"],
      "rewrites": [{ "source": "**", "destination": "/index.html" }]
    }
  ]
}
```

### Linking targets to Firebase Hosting sites

Firebase Hosting targets must be linked to actual Firebase Hosting sites:

```bash
# Create a new Hosting site in your Firebase project (do this once)
firebase hosting:sites:create my-project-admin

# Link the target name to the site
firebase target:apply hosting admin my-project-admin
firebase target:apply hosting app my-project-app
```

### Build and deploy workflow

```bash
# Build a specific frontend
yarn build:admin    # yarn workspace @vue-firebase-express/admin build

# Deploy only that target
firebase deploy --only hosting:admin

# Build and deploy all frontends
yarn build
yarn build:admin
firebase deploy --only hosting
```

### Deployment flow diagram

```mermaid
graph LR
    A[yarn build:admin] --> B[packages/admin/dist/]
    C[yarn build] --> D[packages/app/dist/]
    B --> E[firebase deploy --only hosting:admin]
    D --> F[firebase deploy --only hosting:app]
    E --> G[Firebase Hosting: admin site]
    F --> H[Firebase Hosting: app site]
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
