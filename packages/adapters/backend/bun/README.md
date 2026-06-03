# @vue-firebase-express/adapter-bun

Bun-native backend adapter implementing `BackendPort`. Uses **Hono** as the HTTP framework running on `Bun.serve` — full path parameter support, CORS middleware, and optimized trie routing with zero Node.js dependencies.

## When to choose

- You want the Bun runtime's faster startup and native TypeScript execution
- Deploying to Fly.io, any VPS, or container platform that supports Bun
- Minimal footprint — only `hono` as a runtime peer dependency, no Express or Node HTTP abstractions
- Projects already committed to the Bun ecosystem (Bun bundler, Bun test runner, `bun install`)

## Install

Requires the **Bun runtime** (`>= 1.0`):

```bash
curl -fsSL https://bun.sh/install | bash
```

Add `hono` to your backend package:

```bash
bun add hono
```

## Quick start

```typescript
import * as admin from 'firebase-admin';
import { BunAdapter } from '@vue-firebase-express/adapter-bun';
import { initAdmin } from '../../shared/src/helpers/initAdmin';
import { withAuth } from '../../shared/src/helpers/backend';

// Reads SERVICE_ACCOUNT_JSON / SERVICE_ACCOUNT_PATH / GOOGLE_APPLICATION_CREDENTIALS / ADC
initAdmin();

const adapter = new BunAdapter({
  verifyToken: (token) => admin.auth().verifyIdToken(token),
});

// Callable — POST /__callable/ping (auth handled automatically)
adapter.registerCallable('ping', async () => ({
  pong: true,
  timestamp: new Date().toISOString(),
}));

// Auth-required callable
adapter.registerCallable('getProfile', (_data, ctx) =>
  withAuth(ctx, async (uid) => {
    // use AdminClientProvider + database classes here
    return { uid };
  })
);

// Raw HTTP route with path parameters
adapter.registerRoute('GET', '/users/:id', async (req, res) => {
  const { id } = req.params;  // ✅ path params work
  res.json({ id });
});

// Scheduled — manual trigger via GET /__scheduled/dailyCleanup
adapter.registerScheduled('dailyCleanup', '0 2 * * *', async (event) => {
  console.log('Cleanup at', event.scheduleTime);
});

void adapter.start(parseInt(process.env.PORT ?? '8080'));
```

Run in development:
```bash
bun --watch src/index.ts
```

## CORS

Defaults to allow all origins. To restrict:

```typescript
const adapter = new BunAdapter({
  verifyToken: ...,
  cors: {
    origin: ['https://myapp.com', 'https://admin.myapp.com'],
  },
});

// Disable entirely (e.g. same-origin deployment):
const adapter = new BunAdapter({ cors: false });
```

## Options

```typescript
interface BunAdapterOptions {
  verifyToken?: (token: string) => Promise<{ uid: string; [key: string]: unknown }>;
  cors?: {
    origin?: string | string[];   // default: '*'
    allowHeaders?: string[];      // merged with Content-Type, Authorization
  } | false;
}
```

## Caveats

**Requires Bun runtime.** `Bun.serve` does not exist in Node.js. Do not import this adapter in a Node.js or Cloud Functions environment — use `adapter-express` or `adapter-cloud-functions` instead.

**Scheduled functions need an external cron.** Bun has no built-in scheduler. `registerScheduled` registers a manual HTTP trigger at `GET /__scheduled/:name`. Point GitHub Actions, Cloud Scheduler, or any HTTP cron service at that URL.

**Some Node.js APIs differ in Bun.** Bun implements most of the Node.js standard library, but gaps exist (native addons, some `crypto` edge cases, `vm` module). Check [bun.sh/docs/runtime/nodejs-apis](https://bun.sh/docs/runtime/nodejs-apis) if you rely on Node built-ins.
