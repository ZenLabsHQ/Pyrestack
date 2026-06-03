# Database

## Firestore Data Model

Every document created through `BaseDatabase` gets a standard set of audit fields automatically:

```
Collection: users
└── {uid}
    ├── id            string
    ├── createdAt     Timestamp
    ├── updatedAt     Timestamp
    ├── createdById   string
    ├── createdBy     { id, name, email }
    ├── updatedById   string
    ├── updatedBy     { id, name, email }
    ├── isDeleted     boolean   ← soft-delete flag
    ├── deletedAt     Timestamp | null
    ├── deletedById   string
    └── deletedBy     { id, name, email }
```

Subcollections follow the same schema:

```
Collection: posts/{postId}/comments
└── {commentId}
    ├── id
    ├── body
    └── ... (same audit fields)
```

---

## `BaseDatabase<T>`

`BaseDatabase<T>` is an abstract class in `packages/shared/src/db/BaseDatabase.ts`. Extend it to create an entity database class. The only required method is `collectionName()`.

```ts
import type { Model } from '@vue-firebase-express/shared';
import { BaseDatabase } from '@vue-firebase-express/shared';

interface Post extends Model {
  title: string;
  body: string;
  authorId: string;
}

class PostDatabase extends BaseDatabase<Post> {
  collectionName() { return 'posts'; }
}
```

### Available methods

| Method | Signature | Notes |
|---|---|---|
| `get` | `(id: ID) => Promise<T \| null>` | Returns null if not found |
| `create` | `(params: Optional<T>) => Promise<T>` | Auto-generates id, timestamps, audit fields |
| `update` | `(id: ID, data: Optional<T>) => Promise<void>` | Merges — only sends fields you provide |
| `delete` | `(id: ID) => Promise<void>` | Soft-delete: sets `isDeleted=true` |
| `hardDelete` | `(id: ID) => Promise<void>` | Permanently removes the document |
| `list` | `(queryFn?) => Promise<T[]>` | Optional fluent query builder |
| `count` | `(queryFn?) => Promise<number>` | Count matching documents |
| `watch` | `(callback, queryFn?) => UnsubscribeFn` | Real-time collection listener |
| `watchOne` | `(id, callback) => UnsubscribeFn` | Real-time single-document listener |
| `increment` | `(id, field, amount) => Promise<void>` | Atomic Firestore increment |

`create` and `update` both call `provider.getCurrentUser()` to stamp the audit fields. On the browser this reads Firebase Auth; on the server it reads from the injected `context.auth.uid`.

---

## `ChildDatabase<T, R>`

`ChildDatabase<T, R>` extends `BaseDatabase<T>` for Firestore subcollections. It calls `provider.setParentPath(parentCollection/parentId)` in its constructor so all queries are scoped to the subcollection path.

```ts
import { ChildDatabase } from '@vue-firebase-express/shared';

interface Comment extends Model {
  body: string;
  authorId: string;
}

class CommentDatabase extends ChildDatabase<Comment, PostDatabase> {
  collectionName() { return 'comments'; }
}

// Firestore path: posts/post-abc/comments
const db = new CommentDatabase({
  provider: new BrowserClientProvider(),
  parentId: 'post-abc',
  parentDb: new PostDatabase({ provider: new BrowserClientProvider() }),
});

const comments = await db.list();
const comment = await db.create({ body: 'Great post!', authorId: uid });
```

`getParentDb()` returns the parent database instance if you need to traverse up the tree.

---

## `BrowserClientProvider` vs `AdminClientProvider`

| | `BrowserClientProvider` | `AdminClientProvider` |
|---|---|---|
| SDK | `firebase/firestore` (JS SDK) | `firebase-admin` |
| Where it runs | Browser only | Server only (Express, Cloud Functions, Bun) |
| Auth resolution | Reads from `getAuth().currentUser` or `onAuthStateChanged` | Reads from `context.auth.uid` (pre-verified token) |
| Import | `@vue-firebase-express/shared` | Direct import from `shared/src/providers/AdminClientProvider` — NOT in the shared barrel (avoids bundling `firebase-admin` in the browser) |
| Real-time listeners | Yes (`onSnapshot`) | Yes (admin SDK `onSnapshot`) |

```ts
// Browser
import { BrowserClientProvider } from '@vue-firebase-express/shared';
const provider = new BrowserClientProvider();  // uses already-initialized Firebase app

// Server — import directly, not from the barrel
import { AdminClientProvider } from '../../shared/src/providers/AdminClientProvider';
const provider = new AdminClientProvider({ context: { auth: { uid } } });
```

Each `BaseDatabase` constructor calls `provider.copy()` so every database instance owns an independent copy of the collection config — no cross-contamination between instances.

---

## Query Patterns

`list()` and `count()` accept a fluent `QueryBuilderPort`. Chain `where`, `orderBy`, `limit`, and `startAfter`:

```ts
// Simple filter
const activePosts = await postDb.list((qb) =>
  qb.where('isDeleted', '==', false).orderBy('createdAt', 'desc').limit(20)
);

// Pagination: pass the last document's cursor value to startAfter
const page2 = await postDb.list((qb) =>
  qb
    .where('isDeleted', '==', false)
    .orderBy('createdAt', 'desc')
    .startAfter(lastPost.createdAt)
    .limit(20)
);

// Count
const total = await postDb.count((qb) =>
  qb.where('authorId', '==', uid).where('isDeleted', '==', false)
);
```

Supported `where` operators: `==`, `!=`, `>`, `>=`, `<`, `<=`, `in`, `not-in`, `array-contains`, `array-contains-any`.

---

## Cache Stores

`packages/shared/src/stores/cache.ts` exports three Pinia store factories. All stores persist to `localStorage` automatically via `pinia-plugin-persistedstate`.

### Factory functions

| Factory | Use for | isEmpty default |
|---|---|---|
| `defineCacheStore<T>` | Any type; you supply `isEmpty` | Custom predicate |
| `defineArrayCacheStore<T>` | Arrays | `arr.length === 0` |
| `defineObjectCacheStore<T>` | Key-partitioned maps (e.g., per-user data) | key not present |

### Reload policies

`loadAndUpdateCache(blocking?, reloadPolicy?)` controls when data is refreshed:

| `reloadPolicy` | `blocking=false` | `blocking=true` |
|---|---|---|
| `'once'` (default) | Return cache immediately; background-refresh **once** per session (`state.finished === false`) | Always fetch fresh, await result |
| `'never'` | Return cache immediately; never background-refresh | Always fetch fresh, await result |
| `'always'` | Return cache immediately; **always** background-refresh | Always fetch fresh, await result |

- `blocking=true` — use in router guards where you must have fresh data before rendering.
- `blocking=false` — use in components for instant display; stale-while-revalidate behavior.

### Defining a store

```ts
// packages/app/src/stores/posts.ts
import { defineArrayCacheStore } from '@vue-firebase-express/shared';
import { postDb } from '../db/post.db';  // PostDatabase instance

export const usePostStore = defineArrayCacheStore(
  'posts',                               // store id + localStorage key
  [],                                    // initial value
  () => postDb.list((qb) =>             // fetch function
    qb.where('isDeleted', '==', false).orderBy('createdAt', 'desc')
  ),
);
```

### Full flow: Firestore → database → cache → Vue component

```mermaid
flowchart TD
    FS[(Firestore\nposts collection)]
    DB["PostDatabase\n.list(qb => qb.where(...))"]
    STORE["usePostStore\n(Pinia + localStorage)"]
    COMP["PostList.vue\nusePostStore()"]

    FS -->|"getDocs(query)"| DB
    DB -->|"Post[]"| STORE
    STORE -->|"cache.value"| COMP

    COMP -->|"loadAndUpdateCache(false, 'once')"| STORE
    STORE -->|"cache miss or 'once'"| DB
```

In a component:

```ts
// PostList.vue
import { onMounted, computed } from 'vue';
import { usePostStore } from '../stores/posts';

const postStore = usePostStore();

// Show cached data immediately, refresh once in background
onMounted(() => postStore.loadAndUpdateCache(false, 'once'));

const posts = computed(() => postStore.cache);
const isLoading = computed(() => postStore.state.loading);
```

For key-partitioned data (e.g., per-user profile):

```ts
export const useProfileStore = defineObjectCacheStore(
  'profiles',
  {},
  (uid: string) => userDb.get(uid).then(u => u!),
);

// In component
await profileStore.loadAndUpdateCache(userId, false, 'once');
const profile = computed(() => profileStore.getItem(userId));
```

---

## Watch (Real-time Updates)

Both `watch` and `watchOne` return an `UnsubscribeFn`. Call it to stop listening.

```ts
// Watch a collection with a query
const unsubscribe = postDb.watch(
  (posts) => {
    postStore.setCache(posts);
  },
  (qb) => qb.where('authorId', '==', uid).where('isDeleted', '==', false),
);

// Watch a single document
const unsubOne = postDb.watchOne('post-abc', (post) => {
  if (post) currentPost.value = post;
});

// Clean up in Vue
onUnmounted(() => {
  unsubscribe();
  unsubOne();
});
```

`watchOne` passes `null` to the callback when the document does not exist or is deleted.
