# @vue-firebase-express/adapter-bun

Bun-native backend adapter implementing `BackendPort`. Uses `Bun.serve` directly — no Express, no Node HTTP, zero npm runtime dependencies.

## When to choose

- Maximum performance benchmarks — Bun's HTTP server is significantly faster than Node/Express for raw throughput
- Edge deployments on platforms that support Bun: Fly.io, Bun Cloud, or any VPS where you install the Bun runtime
- Minimal dependency footprint — the only peer dependency is `@vue-firebase-express/shared`; no `express`, no `cors`, no middleware stack
- Projects already committed to the Bun ecosystem (Bun test runner, Bun bundler, Bun shell)

## Install

This adapter requires the **Bun runtime** (`>= 1.0`). Install it via:

```bash
curl -fsSL https://bun.sh/install | bash
```

Then install project dependencies with Bun instead of Yarn/npm:

```bash
bun install
```

## Quick start

```typescript
import { BunAdapter } from '@vue-firebase-express/adapter-bun';

const adapter = new BunAdapter();

// REST route
adapter.registerRoute('GET', '/api/health', async (_req, res) => {
  res.json({ status: 'ok' });
});

// REST route with body
adapter.registerRoute('POST', '/api/echo', async (req, res) => {
  res.json({ received: req.body });
});

// Callable (POST /__callable/greet)
adapter.registerCallable<{ name: string }, { message: string }>(
  'greet',
  async (data, ctx) => {
    console.log('called by uid:', ctx.auth?.uid ?? 'anonymous');
    return { message: `Hello, ${data.name}!` };
  },
);

// Scheduled — manual trigger via GET /__scheduled/dailyCleanup
adapter.registerScheduled('dailyCleanup', '0 2 * * *', async (event) => {
  console.log('Cleanup at', event.scheduleTime);
});

await adapter.start(8080);
```

Run with:

```bash
bun run src/index.ts
```

## Caveats

**Not Node.js compatible.** This adapter calls `Bun.serve` at runtime, which does not exist in Node.js. Do not import this adapter in a Node.js or Cloud Functions environment.

**Scheduled functions require an external cron.** Bun has no built-in scheduler. `registerScheduled` logs a warning at startup and registers a manual trigger at `GET /__scheduled/:name`. Point GitHub Actions, Cloud Scheduler, or any HTTP cron at that endpoint.

**Some Node.js APIs differ in Bun.** Bun implements the majority of the Node.js standard library, but there are gaps (e.g., some `crypto` edge cases, native addons, `vm` module). Check [bun.sh/docs/runtime/nodejs-apis](https://bun.sh/docs/runtime/nodejs-apis) if you rely on Node built-ins.

**Route parameters are not parsed.** The current implementation does exact-path matching. For parameterised routes like `/api/users/:id`, use the Express adapter or implement a router on top of `BunAdapter.handleRequest`.
