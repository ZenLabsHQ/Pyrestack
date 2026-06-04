# vue-firebase-express

Production-ready boilerplate for **Vue 3 + Firebase** projects. Backend-agnostic and UI-agnostic by design — swap runtimes and frameworks without touching business logic.

## Stack

| Layer | Options |
|---|---|
| **Frontend** | Vue 3, TypeScript, Pinia, Vue Router 4 |
| **UI Framework** | Vuetify 4 · Tailwind CSS v4 · None |
| **Backend** | Cloud Functions · Express (Node 22) · Bun + Hono |
| **Database** | Firestore (via provider pattern — same classes client & server) |
| **Auth** | Firebase Auth (email/password + Google OAuth) |
| **Storage** | Firebase Storage (resumable uploads, presigned URLs) |
| **State** | Pinia with `defineCacheStore` — lazy-load, localStorage persist, reload policies |
| **Build** | Vite (frontend) · esbuild (backend) |
| **Testing** | Vitest (shared package) |

## Architecture in one sentence

Ports-and-adapters: `packages/shared` defines interfaces, adapter packages implement them, your app code depends only on interfaces — never on Firebase, Express, or Vuetify directly.

```
Vue App
  └── BackendPort ──► CloudFunctionsAdapter  (firebase deploy)
                  ──► ExpressAdapter         (Node 22, Railway/Render)
                  ──► BunAdapter + Hono      (Bun runtime, Fly.io)

Firestore access
  └── DatabaseProviderPort ──► BrowserClientProvider  (firebase JS SDK, browser)
                           ──► AdminClientProvider    (firebase-admin, server)
```

## Quick start

```bash
# 1. Clone and install
git clone <repo>
cd vue-firebase-express
yarn install

# 2. Set your Firebase project ID in .firebaserc
#    Replace "your-project-id" with your real project ID (Firebase Console → Project Settings)
#    Use the same ID for default, dev, and prod (or separate projects per environment)

# 3. Configure the frontend env
cp packages/app/.env.example packages/app/.env.local
# Fill in VITE_FIREBASE_* values — find them in Firebase Console → Project Settings → Your apps
# VITE_FIREBASE_PROJECT_ID must match the "default" value in .firebaserc

# 4. Build the functions, then start local emulators
yarn functions:build
# --import/--export-on-exit persists Auth + Firestore data across restarts
firebase emulators:start --import .emulator-data --export-on-exit .emulator-data

# 5. Run the app (in a new terminal)
yarn dev
```

Open [http://localhost:3000](http://localhost:3000).

## Commands

| Command | Description |
|---|---|
| `yarn dev` | Vue app dev server (port 3000) |
| `yarn build` | Build Vue app for production |
| `yarn functions:build` | Bundle Cloud Functions with esbuild |
| `yarn test:shared` | Run Vitest tests in `packages/shared` |
| `yarn scaffold` | Interactive generator — new packages, entities, switch adapters |
| `firebase emulators:start --import .emulator-data --export-on-exit .emulator-data` | Local emulators with data persistence |

## Project structure

```
packages/
├── shared/               # Ports (interfaces), models, DB classes, cache stores
│   └── src/
│       ├── ports/        # DatabaseProviderPort, BackendPort, StoragePort, AuthPort
│       ├── models/       # TypeScript models (User, etc.)
│       ├── db/           # BaseDatabase<T>, ChildDatabase<T,R>, UserDatabase
│       ├── providers/    # BrowserClientProvider, AdminClientProvider
│       ├── stores/       # defineCacheStore, defineArrayCacheStore
│       └── helpers/      # withAuth, requireAdmin, initAdmin, createCaller
│
├── app/                  # Main Vue 3 SPA
│   └── src/
│       ├── bootstrap/    # setupAdapters.ts — UI framework wiring
│       ├── views/        # SignInView, DashboardView, NotFoundView
│       ├── stores/       # auth.ts, notification.ts
│       ├── router/       # Auth + profile guards
│       └── helpers/      # firebase.ts, db/ wrappers
│
├── functions/            # Cloud Functions backend (default)
│   └── src/index.ts      # All callables, routes, scheduled functions
│
└── adapters/
    ├── backend/
    │   ├── cloud-functions/  # CloudFunctionsAdapter
    │   ├── express/          # ExpressAdapter (Node + Express + cors)
    │   └── bun/              # BunAdapter (Bun runtime + Hono)
    ├── auth/                 # FirebaseAuthAdapter
    └── storage/              # FirebaseStorageAdapter, AdminStorageAdapter

scripts/
└── scaffold.ts           # Interactive code generator
```

## Key concepts

**All backend operations are callables** — always POST, never define GET/PUT/DELETE for app data:
```ts
// Server (functions/src/index.ts)
adapter.registerCallable('createPost', (data: { title: string }, ctx) =>
  withAuth(ctx, async (uid) => { /* ... */ })
);

// Client (app/src/helpers/api.ts)
export const createPost = createCaller<{ title: string }, Post>('createPost', config);
```

**Same database class, different provider**:
```ts
// Browser — uses Firebase JS SDK
new PostDatabase({ provider: new BrowserClientProvider({ app: firebaseApp }) })

// Server — uses firebase-admin
new PostDatabase({ provider: new AdminClientProvider({ context: { auth: { uid } } }) })
```

**Switch the entire backend in one command**:
```
yarn scaffold → Switch adapter → choose cloud-functions / express / bun
```

## Documentation

| Doc | Contents |
|---|---|
| [`docs/architecture.md`](docs/architecture.md) | System diagrams, ports-and-adapters, package dependency map |
| [`docs/database.md`](docs/database.md) | Firestore patterns, BaseDatabase, ChildDatabase, cache stores |
| [`docs/backend.md`](docs/backend.md) | Callables, auth middleware, switching runtimes, service accounts |
| [`docs/storage.md`](docs/storage.md) | Resumable uploads, presigned URLs, browser vs server patterns |
| [`docs/development.md`](docs/development.md) | Local setup, emulators, env vars, build & deploy |
| [`docs/infrastructure.md`](docs/infrastructure.md) | Adding packages, entities, deploying multiple apps |
| [`BOILERPLATE.md`](BOILERPLATE.md) | Deep-dive on architectural decisions and patterns |
