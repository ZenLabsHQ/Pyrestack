# @pyrestack/vercel

Vercel Serverless deployment for the Express backend.
This package is the Vercel counterpart to `packages/functions` (Firebase Cloud Functions).

The handler registrations (`registerCallable`, `registerRoute`, `registerScheduled`) are
**identical** between the two — only the adapter and how firebase-admin initializes differ.

---

## Project Structure

```
packages/vercel/
  api/
    index.ts     ← Vercel entry point — registers all handlers, exports Express app
  vercel.json    ← routes everything to api/index.ts, sets 60s function timeout
  tsconfig.json
  README.md
```

---

## Deployment

### 1. Connect the repo to Vercel (twice)

You need **two separate Vercel projects** from the same GitHub repository:

| Project | Root Directory | Purpose |
|---|---|---|
| `your-app` | `packages/app` | Vue frontend |
| `your-api` | `packages/vercel` | Backend API (this package) |

In the Vercel dashboard:
1. **Add New Project** → import your GitHub repo
2. Set **Root Directory** to `packages/vercel`
3. Vercel detects the monorepo and installs from the workspace root automatically
4. Framework Preset: **Other** (not Next.js — this is plain Express)

Repeat for the frontend with Root Directory `packages/app` (Vercel auto-detects Vite).

### 2. Set environment variables (backend project)

In Vercel Dashboard → your API project → Settings → Environment Variables:

| Variable | Required | Description |
|---|---|---|
| `SERVICE_ACCOUNT_JSON` | Yes | Full Firebase service account JSON as a string |
| `CORS_ORIGIN` | Yes | Frontend URL, e.g. `https://your-app.vercel.app` |
| `SENTRY_DSN` | No | Sentry error reporting DSN |

**Getting `SERVICE_ACCOUNT_JSON`:**
1. Firebase Console → Project Settings → Service Accounts → Generate new private key
2. Download the `.json` file
3. Paste the entire file contents (the raw JSON) as the env var value

Vercel handles multi-line values correctly — paste as-is, no base64 encoding needed.

### 3. Set environment variables (frontend project)

In the frontend Vercel project → Settings → Environment Variables:

```
VITE_BACKEND=express
VITE_BACKEND_URL=https://your-api.vercel.app
```

### 4. Deploy

```bash
# From packages/vercel/
yarn deploy
# or push to your connected branch — Vercel auto-deploys
```

---

## Local Development

There are two ways to run the API locally. Choose based on whether you need exact Vercel parity or just fast iteration.

---

### Option A — `dev:local` (fast, no Vercel CLI needed)

Runs the Express app directly with `tsx watch`. Hot-reloads on every save. No Vercel account or linking required.

```bash
# 1. Copy the env example and fill in your Firebase service account
cp packages/vercel/.env.example packages/vercel/.env

# 2. Start the server
yarn workspace @pyrestack/vercel dev:local
# API listening on http://localhost:3001
```

`api/_server.ts` is the local entry point — it imports the app from `api/index.ts` and calls `.listen()`. Vercel ignores files prefixed with `_` so it is never deployed.

---

### Option B — `vercel dev` (faithful Vercel simulation)

Runs the Vercel CLI dev server, which wraps your handler the same way production does — same routing, same function timeout simulation, same env var loading.

```bash
# 1. Link the local project to your Vercel project (once)
cd packages/vercel
vercel link
# Follow the prompts — select your org and project

# 2. Pull production env vars into a local file
vercel env pull .env.local
# Creates packages/vercel/.env.local with all vars from your Vercel project

# 3. Start
yarn workspace @pyrestack/vercel dev
# API listening on http://localhost:3000 (Vercel CLI default port)
```

Use this when you want to catch issues caused by the Vercel serverless wrapper — cold start behaviour, function timeout limits, etc. Use `dev:local` for everyday iteration.

---

### Testing the running API

```bash
# Health check (raw route)
curl http://localhost:3001/health

# Public callable
curl -X POST http://localhost:3001/__callable/ping \
  -H "Content-Type: application/json" \
  -d '{"data": {}}'
# → {"result":{"pong":true,"timestamp":"..."}}

# Authenticated callable — get a real ID token from Firebase first
TOKEN=$(firebase auth:export - 2>/dev/null | head -1)   # or grab from browser DevTools
curl -X POST http://localhost:3001/__callable/getProfile \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"data": {}}'

# Validation error (422)
curl -X POST http://localhost:3001/__callable/createPost \
  -H "Content-Type: application/json" \
  -d '{"data": {"title": ""}}'
# → {"error":{"code":422,"message":"Validation failed","details":["title: Title is required"]}}

# Scheduled job (GET, no auth)
curl http://localhost:3001/__scheduled/dailyCleanup
```

### Getting a Firebase ID token for testing

**From the browser** (easiest):
1. Sign in to your Vue app locally
2. Open DevTools → Console
3. Run: `await firebase.auth().currentUser.getIdToken(true)`
4. Copy the token string

**From the Firebase Auth emulator**:
```bash
# Start emulators, sign in via the app, then grab the token from the network tab
# (look for requests to identitytoolkit.googleapis.com)
```

**With a test user script** (for CI):
```ts
// scripts/get-test-token.ts
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';

const app = initializeApp({ apiKey: '...', projectId: '...' });
const { user } = await signInWithEmailAndPassword(getAuth(app), 'test@example.com', 'password');
console.log(await user.getIdToken());
```

---

## Scheduled Jobs (Cron)

`registerScheduled` exposes `GET /__scheduled/<name>`.
Connect it to [Vercel Cron Jobs](https://vercel.com/docs/cron-jobs) in `vercel.json`:

```json
{
  "crons": [
    {
      "path": "/__scheduled/dailyCleanup",
      "schedule": "0 0 * * *"
    }
  ]
}
```

---

## Switching Adapters

All three adapters implement the same `BackendPort` interface. The handler registrations
in `api/index.ts` are **identical** to `packages/functions/src/index.ts` — only three
things change when switching:

| | Cloud Functions | Vercel (Express) | Bun |
|---|---|---|---|
| **Adapter** | `CloudFunctionsAdapter` | `ExpressAdapter` | `BunAdapter` |
| **firebase-admin init** | `admin.initializeApp()` (ADC automatic) | `initAdmin()` (reads `SERVICE_ACCOUNT_JSON`) | `initAdmin()` (reads `SERVICE_ACCOUNT_JSON`) |
| **Export** | `export = adapter.getExports()` | `export default adapter.getApp()` | `adapter.start(port)` |

### Switching from Vercel → Cloud Functions

1. Open `packages/functions/src/index.ts`
2. Copy your handler registrations from `packages/vercel/api/index.ts`
3. Replace `ExpressAdapter` with `CloudFunctionsAdapter`
4. Replace `initAdmin()` with `admin.initializeApp()`
5. Replace `export default adapter.getApp()` with `export = adapter.getExports()`
6. Deploy via `firebase deploy --only functions`

### Switching from Cloud Functions → Vercel

The reverse: copy handlers from `packages/functions/src/index.ts` into `packages/vercel/api/index.ts`.
The handler bodies are copy-paste compatible.

### Side-by-side (keep both)

You can run both simultaneously — point different clients at each, or use Vercel as
the primary and keep Cloud Functions for specific functions (e.g. scheduled jobs that
need longer than Vercel's 60s limit).

---

## Timeout Limits

| Platform | Max duration |
|---|---|
| Vercel Hobby | 60 seconds |
| Vercel Pro | 300 seconds |
| Firebase Cloud Functions | 540 seconds (9 min) |
| Express/Bun (self-hosted) | No limit |

For AI workflows or video generation that exceed 60s, either:
- Upgrade to Vercel Pro (300s)
- Use the two-step job pattern (`startJob()` / `pollJob()`) so each request is fast
- Deploy to Render/Fly.io with the `BunAdapter` (no timeout)
