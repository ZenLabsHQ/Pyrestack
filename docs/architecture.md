# Architecture

## System Overview

Pyrestack is a Vue 3 SPA backed by Firebase. All app operations go through a **callable** abstraction — the frontend never speaks directly to Firestore or SDK endpoints. The backend runtime is swappable and AI capabilities are additive: drop in any AI, image, or video adapter without touching business logic.

```mermaid
flowchart LR
    subgraph Browser
        Vue["Vue App\n(packages/app)"]
    end

    subgraph "BackendPort (shared)"
        BP["createCaller() → BackendPort"]
    end

    subgraph "Backend Adapters (pick one)"
        CFA["CloudFunctionsAdapter\n(firebase deploy)"]
        EA["ExpressAdapter\n(Railway / Render)"]
        BA["BunAdapter / Hono\n(Fly.io / VPS)"]
        VA["ExpressAdapter\n(Vercel Serverless)"]
    end

    subgraph Firebase
        FS["Firestore"]
        FCF["Cloud Functions"]
        AUTH["Firebase Auth"]
        GCS["Cloud Storage (GCS)"]
    end

    subgraph "AI Layer (optional)"
        AI["AiPort\n(AnthropicAdapter\nOpenAIAdapter\nGeminiAdapter)"]
        IMG["ImageGenerationPort\n(OpenAI DALL-E\nHiggsField\nCloudflare Worker)"]
        VID["VideoGenerationPort\n(HiggsField)"]
        VEC["VectorProviderPort\n(AdminVectorProvider)"]
    end

    Vue -->|"createCaller('name', config)"| BP
    BP --> CFA & EA & BA & VA
    CFA --> FCF
    EA & BA & VA --> FS
    FCF --> FS & AUTH & GCS
    EA & BA & VA --> AI & IMG & VID & VEC
```

The frontend picks the adapter at runtime via `VITE_BACKEND=cloud-functions|express|bun`. Swapping adapters is done with `yarn scaffold → "Switch adapter"`.

---

## Ports and Adapters

**Ports** are TypeScript interfaces in `packages/shared/src/ports/`. They express *what* the system needs — not *how* it is delivered.

### Backend & Infrastructure Ports

| Port | File | Purpose |
|---|---|---|
| `BackendPort` | `Backend.port.ts` | Register callables, routes, scheduled jobs; start the server |
| `DatabaseProviderPort` | `DatabaseProvider.port.ts` | CRUD + queries + real-time on a Firestore collection |
| `AuthPort` | `Auth.port.ts` | Sign in/out, auth state, ID token |
| `StoragePort` | `Storage.port.ts` | Browser-side file upload/download |
| `AdminStoragePort` | `Storage.port.ts` | Server-side presigned URL generation, server uploads |
| `CachePort` | `Cache.port.ts` | Key-value cache with TTL (Redis) |

### AI Ports

| Port | File | Purpose |
|---|---|---|
| `AiPort` | `Ai.port.ts` | LLM chat, embedding, streaming — VLM-capable (text + images) |
| `ImageGenerationPort` | `Image.port.ts` | Generate images from text prompts |
| `VideoGenerationPort` | `Video.port.ts` | Generate video from text or reference image |
| `VectorProviderPort` | `Vector.port.ts` | Store and search vector embeddings |

**Adapters** are concrete implementations in `packages/adapters/`. Application code only sees the port interface.

```
Port (interface)          Adapter (implementation)
──────────────────────    ─────────────────────────────────────────────────────
BackendPort           →   CloudFunctionsAdapter
                          ExpressAdapter
                          BunAdapter
DatabaseProviderPort  →   BrowserClientProvider (firebase JS SDK)
                          AdminClientProvider   (firebase-admin)
AuthPort              →   FirebaseAuthAdapter
StoragePort           →   FirebaseStorageAdapter
AdminStoragePort      →   AdminStorageAdapter
CachePort             →   NativeRedisCacheAdapter
                          UpstashRedisCacheAdapter

AiPort                →   AnthropicAdapter  (Claude 3/4, VLM)
                          OpenAIAdapter     (GPT-4o, VLM)
                          GeminiAdapter     (Gemini 1.5/2.0, VLM)
ImageGenerationPort   →   OpenAIImageAdapter            (DALL-E 3/2)
                          HiggsFieldImageAdapter        (async polling)
                          CloudflareImageWorkerAdapter  (self-hosted, base64 PNG)
VideoGenerationPort   →   HiggsFieldAdapter  (Seadream · Kling · Nano · Banana)
VectorProviderPort    →   AdminVectorProvider   (firebase-admin, server-side)
                          BrowserVectorProvider (write-only — search is server-side)
```

---

## Package Map

```mermaid
graph TD
    shared["@pyrestack/shared\n(ports · models · BaseDatabase\nChildDatabase · cache stores · helpers)"]

    app["packages/app\n(Vue SPA)"]
    functions["packages/functions\n(Cloud Functions entry)"]
    vercel["packages/vercel\n(Vercel Serverless entry)"]
    agent["packages/agent\n(Mastra AI workspace)"]

    adCF["adapter-cloud-functions"]
    adExpress["adapter-express"]
    adBun["adapter-bun"]
    adStorage["adapter-firebase-storage"]
    adAuth["adapter-firebase-auth"]

    aiAdapters["adapters/ai/\nAnthropicAdapter\nOpenAIAdapter\nGeminiAdapter"]
    imgAdapters["adapters/image/\nOpenAIImageAdapter\nHiggsFieldImageAdapter\nCloudflareImageWorkerAdapter"]
    vidAdapters["adapters/video/\nHiggsFieldAdapter"]
    vecAdapters["adapters/vector/\nAdminVectorProvider\nBrowserVectorProvider"]
    cacheAdapters["adapters/cache/\nNativeRedisCacheAdapter\nUpstashRedisCacheAdapter"]

    shared --> app & functions & vercel & agent
    shared --> adCF & adExpress & adBun & adStorage & adAuth
    shared --> aiAdapters & imgAdapters & vidAdapters & vecAdapters & cacheAdapters

    adCF --> functions
    adExpress --> vercel
    app --> adStorage & adAuth
    agent --> aiAdapters & imgAdapters & vidAdapters
```

All packages depend on `shared`. The `functions` and `vercel` packages each pull in exactly one backend adapter. The `agent` package wires AI, image, and video adapters into a Mastra-powered assistant.

---

## Provider Pattern

`BaseDatabase<T>` and `ChildDatabase<T,R>` work identically on both client and server. The difference is the **provider** injected into the constructor.

```mermaid
flowchart LR
    subgraph Browser
        BCP["BrowserClientProvider\n(firebase/firestore JS SDK)\nreads currentUser from Auth"]
        UD1["UserDatabase\n{ provider: BrowserClientProvider }"]
    end

    subgraph Server
        ACP["AdminClientProvider\n(firebase-admin)\nreads uid from CallableContext"]
        UD2["UserDatabase\n{ provider: AdminClientProvider }"]
    end

    UD1 -->|"same class\nsame interface"| BCP
    UD2 -->|"same class\nsame interface"| ACP

    BCP -->|"Firebase JS SDK"| FS[(Firestore)]
    ACP -->|"firebase-admin"| FS
```

```ts
// Browser (Vue component or Pinia store)
const db = new UserDatabase({ provider: new BrowserClientProvider({ app: firebaseApp }) });

// Server (callable handler — any adapter)
import { AdminClientProvider } from '../../shared/src/providers/AdminClientProvider';
const db = new UserDatabase({
  provider: new AdminClientProvider({ context: { auth: { uid } } }),
});
```

---

## VLM (Vision Language Model) Content Flow

All three AI adapters accept the same `AiMessage` type, which supports mixed text + image content. The adapter translates to the SDK-specific format internally.

```ts
// AiMessage — the port interface
interface AiMessage {
  role: 'user' | 'assistant' | 'system';
  content: string | AiContentPart[];
}

type AiContentPart =
  | { type: 'text'; text: string }
  | { type: 'image'; image: string | URL | Uint8Array; mimeType?: string };
```

```mermaid
flowchart LR
    App["App code\nAiMessage[] with AiContentPart[]"]
    Port["AiPort.chat()"]
    Ant["AnthropicAdapter\n→ ContentBlockParam[]\n(url / base64 source)"]
    OAI["OpenAIAdapter\n→ ChatCompletionMessageParam[]\n(image_url content parts)"]
    Gem["GeminiAdapter\n→ Content[]\n(inlineData / fileData Parts)"]

    App --> Port
    Port --> Ant & OAI & Gem
```

---

## Async Job Pattern (Image & Video Generation)

Higgsfield generation takes 5–120 seconds. On serverless platforms (Cloud Functions, Vercel) where requests must return quickly, use the two-step pattern:

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server (callable)
    participant H as Higgsfield API

    C->>S: startImageJob({ prompt })
    S->>H: POST /image/generate
    H-->>S: { jobId }
    S-->>C: { jobId }

    Note over C: store jobId, poll from client

    C->>S: pollImageJob({ jobId })
    S->>H: GET /image/status/{jobId}
    H-->>S: { status: 'completed', url }
    S-->>C: { url }
```

```ts
// In your callable handler:
adapter.registerCallable('startImageJob', (data: { prompt: string }, ctx) =>
  withAuth(ctx, async () => {
    const adapter = new HiggsFieldImageAdapter({ apiKey: process.env.HIGGSFIELD_API_KEY! });
    return { jobId: await adapter.startJob(data.prompt) };
  }),
);

adapter.registerCallable('pollImageJob', (data: { jobId: string }, ctx) =>
  withAuth(ctx, async () => {
    const adapter = new HiggsFieldImageAdapter({ apiKey: process.env.HIGGSFIELD_API_KEY! });
    return adapter.pollJob(data.jobId);
  }),
);
```

---

## Callable Data Flow

End-to-end flow for a typical authenticated callable:

```mermaid
sequenceDiagram
    participant VC as Vue Component
    participant CC as createCaller()
    participant HTTP as HTTP / Cloud Functions SDK
    participant Adapter as Backend Adapter
    participant WA as withAuth()
    participant H as Handler fn
    participant ACP as AdminClientProvider
    participant DB as Firestore

    VC->>CC: getProfile()
    CC->>CC: attach Firebase ID token
    CC->>HTTP: POST callable endpoint
    HTTP->>Adapter: registerCallable handler
    Adapter->>Adapter: verify ID token → uid
    Adapter->>WA: withAuth(ctx, handler)
    WA->>H: handler(data, uid)
    H->>ACP: new AdminClientProvider({ context: { auth: { uid } } })
    ACP->>DB: getCollection().doc(id).get()
    DB-->>ACP: DocumentSnapshot
    ACP-->>H: typed result
    H-->>VC: typed result
```

Key points:
- Token verification happens once inside the adapter, before your handler runs.
- `withAuth(ctx, fn)` extracts the `uid` and throws a 401 if missing — your handler only runs for authenticated requests.
- `AdminClientProvider` is instantiated per-request with the verified `uid` in context, so audit fields are always accurate.
- The same handler code runs identically on Cloud Functions, Express, Bun, or Vercel — only the adapter differs.
