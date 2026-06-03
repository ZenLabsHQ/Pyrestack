# @vue-firebase-express/adapter-cloud-functions

Firebase Cloud Functions v2 backend adapter implementing `BackendPort`.

## When to choose

- Firebase-native projects already using Firestore, Auth, or Storage
- Serverless auto-scaling with zero server management
- You need Firestore/Auth trigger integration alongside HTTP handlers in the same deployment unit
- Pay-per-invocation billing — no idle server costs
- You want `httpsCallable()` compatibility with the Firebase client SDK out of the box

## Install

```bash
yarn add firebase-functions firebase-admin
```

Requires **Node 24** (Firebase Functions v2 default) and the Firebase CLI (`npm i -g firebase-tools`).

## Quick start

Wire the adapter in `functions/src/index.ts`:

```typescript
import { initializeApp } from 'firebase-admin/app';
import { CloudFunctionsAdapter } from '@vue-firebase-express/adapter-cloud-functions';

initializeApp();

const adapter = new CloudFunctionsAdapter();

// REST route — exposed as Cloud Function named "api_health"
adapter.registerRoute('GET', '/api/health', async (_req, res) => {
  res.json({ status: 'ok' });
});

// Callable — compatible with Firebase client httpsCallable()
adapter.registerCallable<{ name: string }, { message: string }>(
  'greet',
  async (data, ctx) => {
    console.log('called by uid:', ctx.auth?.uid);
    return { message: `Hello, ${data.name}!` };
  },
);

// Scheduled — runs via Cloud Scheduler (no external cron needed)
adapter.registerScheduled('dailyCleanup', 'every day 02:00', async (event) => {
  console.log('Cleanup triggered at', event.scheduleTime);
});

// IMPORTANT: export the collected functions so the Firebase runtime picks them up
module.exports = adapter.getExports();
```

Deploy with:

```bash
firebase deploy --only functions
```

## Callable functions

Callable handlers are registered via `onCall` (Firebase Functions v2) and are fully compatible with the Firebase client SDK:

```typescript
import { getFunctions, httpsCallable } from 'firebase/functions';

const functions = getFunctions();
const greet = httpsCallable<{ name: string }, { message: string }>(functions, 'greet');
const result = await greet({ name: 'Alice' });
console.log(result.data.message); // "Hello, Alice!"
```

Authentication context is automatically populated from the Firebase Auth token — no manual `auth` field needed on the client.

## Scheduled functions

Scheduled handlers use `onSchedule` (Firebase Functions v2), which provisions a Cloud Scheduler job automatically on deploy. The `schedule` string follows cron or App Engine cron syntax:

```
'every day 02:00'
'every 5 minutes'
'0 9 * * 1'   // every Monday at 09:00 UTC
```

No external cron configuration required.

## getExports()

Firebase Cloud Functions requires that exported symbols be top-level `module.exports` properties at bundle load time. Because the adapter collects each registered function into an internal map (`exports_`), calling `getExports()` at the end of `index.ts` and assigning the result to `module.exports` satisfies this requirement while keeping registration logic in a single place.

## Cold starts

Cloud Functions v2 with Node 24 typically cold-starts in 1–3 seconds for small bundles. To minimise cold starts:

- Keep your `functions/` bundle lean — avoid importing the entire Firebase Admin SDK when you only need one service
- Set `minInstances: 1` on latency-sensitive callables (increases cost)
- Use `concurrency` (v2 supports up to 1000 concurrent requests per instance) to reduce cold-start frequency under load
