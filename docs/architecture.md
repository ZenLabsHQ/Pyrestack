# Architecture

## System Overview

The project is a Vue 3 SPA backed by Firebase. All app operations go through a **callable** abstraction — the frontend never speaks directly to Firestore or Cloud Functions URLs. The backend runtime is swappable without touching any business logic.

```mermaid
flowchart LR
    subgraph Browser
        Vue["Vue App\n(packages/app)"]
    end

    subgraph "BackendPort (shared)"
        BP["createCaller() → BackendPort"]
    end

    subgraph "Adapters (pick one)"
        CFA["CloudFunctionsAdapter"]
        EA["ExpressAdapter"]
        BA["BunAdapter / Hono"]
    end

    subgraph Firebase
        FS["Firestore"]
        FCF["Cloud Functions"]
        AUTH["Firebase Auth"]
        GCS["Cloud Storage (GCS)"]
    end

    Vue -->|"createCaller('name', config)"| BP
    BP --> CFA
    BP --> EA
    BP --> BA
    CFA --> FCF
    EA --> FS
    BA --> FS
    FCF --> FS
    FCF --> AUTH
    FCF --> GCS
```

The frontend picks the adapter at runtime via `VITE_BACKEND=cloud-functions|express|bun`. Swapping adapters is done with `yarn scaffold → "Switch adapter"`.

---

## Ports and Adapters

**Ports** are TypeScript interfaces in `packages/shared/src/ports/`. They express *what* the system needs — not *how* it is delivered.

| Port | File | Purpose |
|---|---|---|
| `BackendPort` | `Backend.port.ts` | Register callables, routes, scheduled jobs; start the server |
| `DatabaseProviderPort` | `DatabaseProvider.port.ts` | CRUD + queries + real-time on a Firestore collection |
| `AuthPort` | `Auth.port.ts` | Sign in/out, auth state, ID token |
| `StoragePort` | `Storage.port.ts` | Browser-side file upload/download |
| `AdminStoragePort` | `Storage.port.ts` | Server-side presigned URL generation, server uploads |

**Adapters** are concrete implementations that live in `packages/adapters/`. They import an SDK and fulfill the port contract. Application code only sees the port interface, so the underlying SDK can be replaced by swapping the adapter.

```
Port (interface)          Adapter (implementation)
──────────────────────    ─────────────────────────────────────
BackendPort           →   CloudFunctionsAdapter
                          ExpressAdapter
                          BunAdapter
DatabaseProviderPort  →   BrowserClientProvider (firebase JS SDK)
                          AdminClientProvider   (firebase-admin)
AuthPort              →   FirebaseAuthAdapter
StoragePort           →   FirebaseStorageAdapter
AdminStoragePort      →   AdminStorageAdapter
```

---

## Package Map

```mermaid
graph TD
    shared["@vue-firebase-express/shared\n(ports · models · BaseDatabase\nChildDatabase · cache stores)"]

    app["packages/app\n(Vue SPA)"]
    functions["packages/functions\n(Cloud Functions entry)"]

    adCF["adapter-cloud-functions\n(implements BackendPort)"]
    adExpress["adapter-express\n(implements BackendPort)"]
    adBun["adapter-bun\n(implements BackendPort)"]
    adStorage["adapter-firebase-storage\n(implements StoragePort\nand AdminStoragePort)"]
    adAuth["adapter-auth\n(implements AuthPort)"]

    shared --> app
    shared --> functions
    shared --> adCF
    shared --> adExpress
    shared --> adBun
    shared --> adStorage
    shared --> adAuth

    adCF --> functions
    app --> adStorage
    app --> adAuth
```

All packages depend on `shared`. The `functions` package pulls in exactly one backend adapter (`adapter-cloud-functions` by default). The Vue `app` pulls in storage and auth adapters directly.

---

## Provider Pattern

`BaseDatabase<T>` and `ChildDatabase<T,R>` are database classes that work identically on both client and server. The difference is the **provider** injected into the constructor.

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

Concrete example — same `UserDatabase` class, two providers:

```ts
// Browser (Vue component or Pinia store)
import { BrowserClientProvider } from '@shared/providers/BrowserClientProvider';
const db = new UserDatabase({ provider: new BrowserClientProvider() });

// Server (Cloud Function handler)
import { AdminClientProvider } from '../../shared/src/providers/AdminClientProvider';
const db = new UserDatabase({
  provider: new AdminClientProvider({ context: { auth: { uid } } }),
});
```

`AdminClientProvider` resolves the current user from `context.auth.uid` (passed by the adapter after token verification). It never calls Firebase Auth SDK — it trusts the already-verified token.

---

## Callable Data Flow

End-to-end flow for a typical authenticated callable:

```mermaid
sequenceDiagram
    participant VC as Vue Component
    participant CC as createCaller()
    participant HTTP as HTTP / Cloud Functions SDK
    participant Adapter as CloudFunctionsAdapter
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
    ACP-->>H: wrapped DocumentSnapshot
    H-->>VC: typed result
```

Key points:
- Token verification happens once inside the adapter, before your handler runs.
- `withAuth(ctx, fn)` extracts the `uid` and throws a 401 if missing — your handler only runs for authenticated requests.
- `AdminClientProvider` is instantiated per-request with the verified `uid` in `context`, so audit fields (`createdById`, `updatedById`) are always accurate.
