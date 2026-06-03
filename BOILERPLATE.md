# vue-firebase-express Boilerplate

A production-ready, ports-and-adapters scaffold for Vue 3 + Firebase projects. Backend-agnostic and UI-framework-agnostic by design.

## 1. Why Ports and Adapters

The training-portal codebase (the reference implementation this boilerplate is extracted from) made one architectural decision that paid outsized dividends: the same database class works identically in the browser (Firebase JS SDK) and in Cloud Functions (firebase-admin SDK) because neither depends on the SDK directly — they depend on an interface. This boilerplate formalizes that pattern into a general architectural principle.

Ports and adapters (also called Hexagonal Architecture) separates _what your application does_ (core logic) from _how it talks to the outside world_ (databases, frameworks, SDKs). The result: swapping from Cloud Functions to Express, or from Vuetify to Tailwind, requires changing one file — the adapter wiring in `bootstrap/setupAdapters.ts` — without touching any business logic.

## 2. Provider Pattern

The provider pattern is the most important structural pattern extracted from training-portal. The same `UserDatabase` class runs in both the Vue app and Cloud Functions because the Firestore SDK is injected, not imported.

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
import { UserDatabase } from '@vue-firebase-express/shared';

async function getUser(id: string, provider: DatabaseProviderPort) {
  return new UserDatabase({ provider }).get(id);
}

// Browser (app/src/helpers/db/index.ts):
const provider = new BrowserClientProvider({ app: firebaseApp });

// Cloud Functions (functions/src/index.ts):
const provider = new AdminClientProvider({ context: req });
```

The `DatabaseProviderPort` interface is the port. `BrowserClientProvider` and `AdminClientProvider` are the adapters. `BaseDatabase` (and all classes extending it) depend only on the port — never on Firebase directly.

**Pattern source**: `training-portal/packages/shared/src/providers/`

## 3. `defineCacheStore` Guide

`defineCacheStore<T>()` creates a Pinia store that lazily loads data from Firestore and caches it in localStorage. It is the dominant state management pattern in training-portal and is preserved exactly in this boilerplate.

| Reload Policy | `loadAndUpdateCache(blocking, policy)` | When to use |
|---|---|---|
| `'once'` (default) | Returns cache immediately; refreshes in background **once** per session (when `state.finished === false`) | Most data: user profile, settings, lists that don't change frequently |
| `'never'` | Returns cache immediately; **never** background-refreshes | Immutable reference data (e.g. country list) |
| `'always'` | Returns cache immediately; **always** background-refreshes | Data that changes frequently and must stay fresh |
| blocking=true | **Awaits** fresh data before resolving; ignores reload policy | Router guards that need fresh auth/profile before deciding redirect |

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

**Pattern source**: `training-portal/packages/shared/src/stores/cache.ts`

## 4. Adding a New Entity

Follow these four steps to add any new entity (e.g., `Post`):

### Step 1 — Create the model
```typescript
// packages/shared/src/models/Post.ts
import type { Model } from './models';

export interface Post extends Model {
  title: string;
  body: string;
  authorId: string;
  publishedAt: Date | null;
}
```

Add to `packages/shared/src/models/index.ts`.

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

Add to `packages/shared/src/db/index.ts`.

### Step 3 — Create the Pinia store
```typescript
// packages/app/src/stores/posts.ts
import { defineArrayCacheStore } from '@shared/stores/cache';
import { getPosts } from '@/helpers/db/posts';

export const usePostsStore = defineArrayCacheStore('posts', [], getPosts);
```

### Step 4 — Create the thin helper
```typescript
// packages/app/src/helpers/db/posts.ts
import { getClientProvider } from './index';
import { PostDatabase } from '@shared/db/PostDatabase';

export async function getPosts(): Promise<Post[]> {
  return new PostDatabase({ provider: getClientProvider() }).listByAuthor(currentUserId);
}
```

## 5. Swapping the Backend

To switch from Express to Cloud Functions (or vice versa) without touching `packages/app/`:

1. Run `npx ts-node scripts/scaffold.ts` and choose a different backend
2. Or manually: change `VITE_BACKEND` in `.env` and install the new adapter package
3. The adapter wiring in `bootstrap/setupAdapters.ts` is the only file that changes

The core rule: `packages/app/src/` imports `BackendPort`, never `express` or `firebase-functions`. Only the adapter package imports the concrete SDK.

**Cloud Functions → Express:**
```bash
yarn workspace @vue-firebase-express/adapter-express add express cors
# Update setupAdapters.ts to use ExpressAdapter
```

**Express → Cloud Functions:**
```bash
cd packages/functions && yarn add firebase-functions firebase-admin
# Update setupAdapters.ts to use CloudFunctionsAdapter
```

## 6. Swapping the UI Framework

Vuetify and Tailwind both implement `UIFrameworkPort`. The Vue app only calls `app.use(uiPlugin)` — it never imports Vuetify or Tailwind directly.

**Switch from Vuetify to Tailwind:**
```bash
npx ts-node scripts/scaffold.ts  # choose tailwind
# Or manually:
yarn workspace @vue-firebase-express/app add -D tailwindcss autoprefixer postcss
# Add tailwind.config.js using toTailwindConfig() from packages/adapters/ui/tailwind/tokens.ts
# VITE_UI=tailwind in .env
```

Note: `TailwindAdapter.createPlugin()` returns a no-op Vue plugin because Tailwind runs at build time via PostCSS. The adapter's value is in `toTailwindConfig()` which maps `DesignTokens` to `tailwind.config.js`'s `theme.extend` block.

## 7. Design Token Customization

`DesignTokens` is the flat token contract in `packages/shared/src/ports/DesignSystem.port.ts`. All three preset token sets (`DefaultTokens`, `ShadcnTokens`, `DaisyUITokens`) implement it.

**Override a preset:**
```typescript
// packages/app/src/bootstrap/myTokens.ts
import { DefaultTokens } from '@vue-firebase-express/adapter-design-system';
import type { DesignTokens } from '@vue-firebase-express/shared';

export const MyTokens: DesignTokens = {
  ...DefaultTokens,
  colors: {
    ...DefaultTokens.colors,
    primary: '#FF6B00',        // your brand color
    onPrimary: '#FFFFFF',
  },
};
```

Pass `MyTokens` to your UI adapter in `setupAdapters.ts`:
```typescript
const uiPlugin = new VuetifyAdapter().createPlugin(MyTokens);
```

The token shape maps to framework-specific theme APIs via the adapter:
- Vuetify: `toVuetifyColors()` in `packages/adapters/ui/vuetify/tokens.ts`
- Tailwind: `toTailwindConfig()` in `packages/adapters/ui/tailwind/tokens.ts`

## 8. Monorepo Conventions

**Why `packages/functions` is excluded from root workspaces:**

Cloud Functions must compile to CommonJS (`"type": "commonjs"`) and targets Node 24, while all other packages use ESM (`"type": "module"`). Mixing these in a single Yarn workspace causes hoisting conflicts with `firebase-admin` (which ships different bundles for ESM vs CJS). The solution from training-portal: `functions` manages its own `yarn.lock` and `node_modules`.

This is the same reason training-portal's `functions`, `ai`, `reports`, and `watch-providers` are all excluded from the root workspace.

**Workspace membership rules:**

| Package | In root workspaces? | Reason |
|---|---|---|
| `shared` | ✅ Yes | ESM library, depended on by all |
| `app` | ✅ Yes | ESM SPA, Vite build |
| `adapters/*` | ✅ Yes | ESM adapter packages, peer deps |
| `functions` | ❌ No | CommonJS, Node runtime, firebase-admin |

**Cross-package imports:**
- Use path aliases: `@shared/` → `packages/shared/src/` (configured in each package's `tsconfig.json` and `vite.config.ts`)
- Never use relative paths that cross package boundaries (`../../shared/src/...`)
- `adapters/*` packages import port types from `@vue-firebase-express/shared`
- `app` imports helpers from `@shared/*` via alias; never imports from adapter packages directly (only via `setupAdapters.ts`)
