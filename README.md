# Pyrestack

Production-ready boilerplate for **Vue 3 + Firebase** projects. Backend-agnostic, UI-agnostic, and AI-ready by design — swap runtimes, frameworks, and AI providers without touching business logic.

## Stack

| Layer | Options |
|---|---|
| **Frontend** | Vue 3, TypeScript, Pinia, Vue Router 4 |
| **UI Framework** | Vuetify 4 · Tailwind CSS v4 · None |
| **Backend** | Cloud Functions · Express (Node 22) · Bun + Hono · Vercel Serverless |
| **Database** | Firestore (via provider pattern — same classes client & server) |
| **Auth** | Firebase Auth (email/password + Google OAuth) |
| **Storage** | Firebase Storage (resumable uploads, presigned URLs) |
| **AI / LLM** | Anthropic (Claude) · OpenAI (GPT-4o) · Google (Gemini) — VLM-capable |
| **Image Gen** | OpenAI DALL-E · Higgsfield · Cloudflare Image Worker (self-hosted) |
| **Video Gen** | Higgsfield (Seadream · Kling · Nano · Banana) |
| **Vector Search** | Firestore vector index (Admin SDK) |
| **Cache** | Upstash Redis · Native Redis |
| **Agent** | Mastra — assistant agent, research workflow, RAG, image & video tools |
| **State** | Pinia with `defineCacheStore` — lazy-load, localStorage persist, reload policies |
| **Build** | Vite (frontend) · esbuild (backend) |
| **Testing** | Vitest (shared package) |

## Architecture in one sentence

Ports-and-adapters: `packages/shared` defines interfaces, adapter packages implement them, your app code depends only on interfaces — never on Firebase, Express, Vuetify, or any AI SDK directly.

```
Vue App
  └── BackendPort ──► CloudFunctionsAdapter  (firebase deploy)
                  ──► ExpressAdapter         (Node 22, Railway/Render)
                  ──► BunAdapter + Hono      (Bun runtime, Fly.io)
                  ──► ExpressAdapter         (Vercel Serverless — packages/vercel)

Firestore access
  └── DatabaseProviderPort ──► BrowserClientProvider  (firebase JS SDK, browser)
                           ──► AdminClientProvider    (firebase-admin, server)

AI / LLM
  └── AiPort ──► AnthropicAdapter   (Claude 3/4, VLM)
           ──► OpenAIAdapter        (GPT-4o, VLM)
           ──► GeminiAdapter        (Gemini 1.5/2.0, VLM)

Image Generation
  └── ImageGenerationPort ──► OpenAIImageAdapter            (DALL-E 3/2)
                          ──► HiggsFieldImageAdapter        (async polling)
                          ──► CloudflareImageWorkerAdapter  (self-hosted, base64 PNG)

Video Generation
  └── VideoGenerationPort ──► HiggsFieldAdapter  (Seadream, Kling, Nano, Banana)

Vector Search
  └── VectorProviderPort ──► AdminVectorProvider   (firebase-admin, server-only)
                         ──► BrowserVectorProvider (store only — search is server-side)
```

## Quick start

```bash
# 1. Clone and install
git clone <repo>
cd pyrestack
yarn install

# 2. Set your Firebase project ID in .firebaserc
#    Replace "your-project-id" with your real project ID (Firebase Console → Project Settings)

# 3. Configure the frontend env
cp packages/app/.env.example packages/app/.env.local
# Fill in VITE_FIREBASE_* values — Firebase Console → Project Settings → Your apps

# 4. Build the functions, then start local emulators
yarn functions:build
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
│       ├── ports/        # BackendPort, DatabaseProviderPort, AuthPort, StoragePort,
│       │                 # AiPort, ImageGenerationPort, VideoGenerationPort,
│       │                 # VectorProviderPort, CachePort
│       ├── models/       # TypeScript models (User, ApiError, etc.)
│       ├── db/           # BaseDatabase<T>, ChildDatabase<T,R>, UserDatabase
│       ├── providers/    # BrowserClientProvider, AdminClientProvider
│       ├── stores/       # defineCacheStore, defineArrayCacheStore
│       └── helpers/      # withAuth, requireAdmin, initAdmin, createCaller, validate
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
├── vercel/               # Vercel Serverless backend (alternative to Cloud Functions)
│   └── api/index.ts      # Same callables/routes as functions/ — only adapter differs
│
├── agent/                # Mastra AI agent workspace
│   └── src/
│       ├── mastra.ts           # createMastraInstance / createMastraFromEnv
│       ├── agents/             # assistant.agent.ts — LLM + RAG + image/video tools
│       ├── tools/              # datetime, knowledge, image, video tools
│       └── workflows/          # research.workflow.ts — 3-step AI pipeline
│
└── adapters/
    ├── backend/
    │   ├── cloud-functions/    # CloudFunctionsAdapter
    │   ├── express/            # ExpressAdapter (Node + Express + cors)
    │   └── bun/                # BunAdapter (Bun runtime + Hono)
    ├── ai/                     # AnthropicAdapter, OpenAIAdapter, GeminiAdapter (VLM)
    ├── image/                  # OpenAIImageAdapter, HiggsFieldImageAdapter,
    │                           # CloudflareImageWorkerAdapter
    ├── video/                  # HiggsFieldAdapter (Seadream/Kling/Nano/Banana)
    ├── vector/                 # AdminVectorProvider, BrowserVectorProvider
    ├── cache/                  # NativeRedisCacheAdapter, UpstashRedisCacheAdapter
    ├── auth/                   # FirebaseAuthAdapter
    └── storage/                # FirebaseStorageAdapter, AdminStorageAdapter

scripts/
└── scaffold.ts           # Interactive code generator
```

## Key concepts

**All backend operations are callables** — always POST, never define GET/PUT/DELETE for app data:
```ts
// Server (functions/src/index.ts or vercel/api/index.ts)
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

**AI with vision (VLM)**:
```ts
import { AnthropicAdapter } from './adapters/ai/AnthropicAdapter';

const ai = new AnthropicAdapter({ apiKey: process.env.ANTHROPIC_API_KEY! });

// Text only
const reply = await ai.chat([{ role: 'user', content: 'What is Pyrestack?' }]);

// With image (URL, base64, or Uint8Array)
const reply2 = await ai.chat([{
  role: 'user',
  content: [
    { type: 'image', image: 'https://example.com/screenshot.png' },
    { type: 'text', text: 'What does this UI show?' },
  ],
}]);
```

**Image and video generation via the agent**:
```ts
import { createMastraInstance } from '@pyrestack/agent';
import { HiggsFieldImageAdapter } from './adapters/image/HiggsFieldImageAdapter';
import { HiggsFieldAdapter } from './adapters/video/HiggsFieldAdapter';

const mastra = createMastraInstance({
  model: ...,
  imageGenerator: new HiggsFieldImageAdapter({ apiKey: process.env.HIGGSFIELD_API_KEY! }),
  videoGenerator: new HiggsFieldAdapter({ apiKey: process.env.HIGGSFIELD_API_KEY!, defaultModel: 'kling' }),
});
// The agent now understands "generate an image of..." and "make a video of..."
```

**Switch the entire backend in one command**:
```
yarn scaffold → Switch adapter → choose cloud-functions / express / bun
```

**Or deploy to Vercel** — same callables, zero config change:
```ts
// packages/vercel/api/index.ts
// Copy-paste your registerCallable() calls from packages/functions/src/index.ts
// Only the adapter init changes — everything else is identical
export default adapter.getApp();
```

## Deployment options

| Platform | Package | Cost | Cold starts | Max duration |
|---|---|---|---|---|
| Firebase Cloud Functions | `packages/functions` | Pay-per-use (free tier) | Yes | 540s |
| Vercel Serverless | `packages/vercel` | Free hobby tier | Yes | 60s (300s Pro) |
| Express on Railway/Render | any Express package | ~$5/mo | No | Unlimited |
| Bun on Fly.io | any Bun package | ~$3/mo | No | Unlimited |

For AI/video workloads exceeding 60s, use the `startJob()`/`pollJob()` two-step pattern or deploy to a long-running server.

## Documentation

| Doc | Contents |
|---|---|
| [`docs/architecture.md`](docs/architecture.md) | System diagrams, ports-and-adapters, full adapter map |
| [`docs/backend.md`](docs/backend.md) | Callables, auth middleware, switching runtimes, service accounts |
| [`docs/deployment.md`](docs/deployment.md) | Step-by-step deploy for every platform — Cloud Functions, Vercel, Railway, Fly.io, CI/CD |
| [`docs/database.md`](docs/database.md) | Firestore patterns, BaseDatabase, ChildDatabase, cache stores |
| [`docs/storage.md`](docs/storage.md) | Resumable uploads, presigned URLs, browser vs server patterns |
| [`docs/development.md`](docs/development.md) | Local setup, emulators, env vars, build & deploy |
| [`docs/infrastructure.md`](docs/infrastructure.md) | Adding packages, entities, deploying multiple apps |
| [`packages/agent/README.md`](packages/agent/README.md) | AI agent setup, RAG, image/video generation, Mastra wiring |
| [`packages/vercel/README.md`](packages/vercel/README.md) | Vercel-specific deployment details, env vars, switching adapters |
| [`BOILERPLATE.md`](BOILERPLATE.md) | Deep-dive on architectural decisions and patterns |
