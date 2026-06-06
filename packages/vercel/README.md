# @vue-firebase-express/vercel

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

```bash
# Install Vercel CLI if needed
yarn global add vercel

# From packages/vercel/
yarn dev
# Starts the Vercel dev server at http://localhost:3000
```

Create `packages/vercel/.env` for local secrets:

```env
SERVICE_ACCOUNT_JSON={"type":"service_account","project_id":"..."}
CORS_ORIGIN=http://localhost:5173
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
