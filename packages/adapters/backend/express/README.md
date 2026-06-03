# @vue-firebase-express/adapter-express

Express.js backend adapter implementing `BackendPort`.

## When to choose

- Traditional Node.js hosting: Railway, Render, Fly.io, a VPS, or any server where you control the process
- Local development — fast startup, familiar `console.log` debugging, no emulator required
- You need the Express middleware ecosystem: rate-limiting (`express-rate-limit`), sessions (`express-session`), authentication (`passport`), file uploads (`multer`), etc.
- You want a single long-running server process instead of per-function cold starts

## Install

```bash
# runtime peer dependencies
yarn add express cors

# type definitions (dev)
yarn add -D @types/express @types/cors
```

## Quick start

```typescript
import { ExpressAdapter } from '@vue-firebase-express/adapter-express';

const adapter = new ExpressAdapter();

// REST route
adapter.registerRoute('GET', '/api/health', async (_req, res) => {
  res.json({ status: 'ok' });
});

// Callable (POST /__callable/greet)
adapter.registerCallable<{ name: string }, { message: string }>(
  'greet',
  async (data, _ctx) => ({ message: `Hello, ${data.name}!` }),
);

// Scheduled (manual trigger via GET /__scheduled/dailyCleanup)
adapter.registerScheduled('dailyCleanup', '0 2 * * *', async (event) => {
  console.log('Running cleanup at', event.scheduleTime);
});

await adapter.start(8080);
```

## Callable functions

Callable handlers are exposed at `POST /__callable/:name`. The request body must be:

```json
{ "data": { "name": "Alice" }, "auth": { "uid": "user123", "token": {} } }
```

The `auth` field is optional. The response body is:

```json
{ "result": { "message": "Hello, Alice!" } }
```

**Note:** This is a simple HTTP convention, not the Firebase client SDK callable protocol. If you need `httpsCallable()` compatibility on the client, use `@vue-firebase-express/adapter-cloud-functions` instead.

## Scheduled functions

Express has no built-in scheduler. When you call `registerScheduled`, the adapter:

1. Logs a console warning at startup
2. Registers a manual trigger endpoint: `GET /__scheduled/:name`

To run scheduled functions on a real schedule, point an external cron service at that endpoint:

| Service | Example |
|---|---|
| GitHub Actions | `schedule: cron: '0 2 * * *'` → `curl https://your-app.com/__scheduled/dailyCleanup` |
| Google Cloud Scheduler | HTTP target: `GET https://your-app.com/__scheduled/dailyCleanup` |
| cron-job.org | Free HTTP cron |

Secure the endpoint with a shared secret header if it is publicly reachable.
