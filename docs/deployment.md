# Deployment Guide

## Overview

Pyrestack has two independent deployment targets — **frontend** and **backend** — and multiple options for each. They deploy separately and only need to agree on the backend URL.

```
Frontend  →  Firebase Hosting  (any backend)
          →  Vercel            (works best when backend is also on Vercel)

Backend   →  Firebase Cloud Functions   (default)
          →  Vercel Serverless          (packages/vercel)
          →  Express on Railway/Render  (packages/functions or any backend pkg)
          →  Bun on Fly.io / VPS        (packages/functions or any backend pkg)
```

### Choosing a backend platform

| Platform | Free tier | Cold starts | Max request | Best for |
|---|---|---|---|---|
| Firebase Cloud Functions | Yes (generous) | ~1–3s | 540s | Firebase-native projects |
| Vercel Hobby | Yes | ~500ms–2s | 60s | Frontend + backend co-hosted on Vercel |
| Vercel Pro | $20/mo | ~500ms–2s | 300s | AI/video workloads on Vercel |
| Railway | $5/mo | None | Unlimited | Always-on Express server |
| Render | Free (spin-down) | ~30s (free) | Unlimited | Budget-friendly Express |
| Fly.io | Free (3 VMs) | None | Unlimited | Bun runtime, low latency |

For AI or video generation workflows that exceed 60s, use the `startJob()`/`pollJob()` pattern or deploy to a long-running server (Railway, Fly.io) instead of a serverless platform.

---

## Prerequisites

```bash
# Firebase CLI (required for Cloud Functions and Hosting)
npm install -g firebase-tools
firebase login
firebase use your-project-id   # or: firebase use --add

# Vercel CLI (required for Vercel deployments)
npm install -g vercel
vercel login

# Bun (required only for the Bun adapter)
curl -fsSL https://bun.sh/install | bash
```

---

## Frontend Deployment

### Firebase Hosting (default)

Firebase Hosting serves the built Vue SPA with automatic HTTPS, CDN, and SPA rewrites.

**1. Build the app**

```bash
yarn workspace @pyrestack/app build
# Output: packages/app/dist/
```

**2. Deploy**

```bash
firebase deploy --only hosting
```

`firebase.json` is already configured to serve from `packages/app/dist/` with a catch-all rewrite to `index.html` for client-side routing.

**3. Production environment variables**

Set these in `packages/app/.env.production` (or Vite build env) before building:

```env
VITE_FIREBASE_API_KEY=AIzaSy...
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project
VITE_FIREBASE_STORAGE_BUCKET=your-project.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=123456789
VITE_FIREBASE_APP_ID=1:123456789:web:abc123

# Leave emulator flags unset (or "no") in production
# VITE_AUTH_EMULATE=no
# VITE_FIRESTORE_EMULATE=no
# VITE_FUNCTIONS_EMULATE=no

# Backend — cloud-functions (default) or express/bun if using an external server
VITE_BACKEND=cloud-functions
VITE_BACKEND_REGION=us-central1
```

For Express/Bun/Vercel backend, replace the last two lines:
```env
VITE_BACKEND=express
VITE_BACKEND_URL=https://your-api.railway.app   # or Vercel URL, Fly.io URL, etc.
```

### Vercel (frontend only)

1. Connect your GitHub repo to Vercel → Add New Project
2. Set **Root Directory** to `packages/app`
3. Vercel auto-detects Vite — no framework config needed
4. Add the `VITE_*` env vars in Vercel Dashboard → Settings → Environment Variables

---

## Backend Deployment

### Option 1 — Firebase Cloud Functions

The default. Requires no server management.

**1. Configure `.firebaserc`**

```json
{
  "projects": {
    "default": "your-project-id",
    "prod": "your-project-id-prod"
  }
}
```

**2. Build**

```bash
yarn functions:build
# Bundles packages/functions/src/index.ts → packages/functions/lib/index.js
```

**3. Deploy**

```bash
firebase deploy --only functions

# Or build + deploy together (predeploy hook in firebase.json handles this automatically):
firebase deploy --only functions
```

The `predeploy` hook in `firebase.json` runs `yarn workspace @pyrestack/functions build` automatically before each deploy, so you can skip the manual build step.

**4. Deploy both functions and hosting at once**

```bash
yarn workspace @pyrestack/app build
firebase deploy
```

**Region configuration**

Set the region in your adapter init:
```ts
const adapter = new CloudFunctionsAdapter({ region: 'asia-southeast1' });
```

Valid regions: `us-central1`, `us-east1`, `europe-west1`, `asia-southeast1`, etc. Update `VITE_BACKEND_REGION` in the frontend `.env` to match.

**Environment variables in Cloud Functions**

Cloud Functions picks up Firebase config and ADC automatically. For custom secrets (OpenAI keys, Higgsfield keys, etc.), use Firebase Secret Manager:

```bash
# Set a secret
echo -n "sk-ant-..." | firebase functions:secrets:set ANTHROPIC_API_KEY

# Reference it in your function
# (the secret is injected automatically when the function runs)
```

Or use `.env` files in `packages/functions/`:
```bash
# packages/functions/.env.prod (gitignored)
HIGGSFIELD_API_KEY=sk-...
OPENAI_API_KEY=sk-...
```

---

### Option 2 — Vercel Serverless (`packages/vercel`)

Deploys the Express backend as a Vercel Serverless Function. The monorepo requires **two separate Vercel projects** from the same GitHub repo.

**1. Backend Vercel project**

In Vercel Dashboard → Add New Project → import your repo:
- **Root Directory**: `packages/vercel`
- **Framework Preset**: Other
- Vercel installs from the workspace root automatically

**2. Frontend Vercel project**

Add another project from the same repo:
- **Root Directory**: `packages/app`
- **Framework Preset**: Vite (auto-detected)

**3. Backend environment variables**

In the API project → Settings → Environment Variables:

| Variable | Required | How to get it |
|---|---|---|
| `SERVICE_ACCOUNT_JSON` | Yes | Firebase Console → Project Settings → Service Accounts → Generate new private key → paste the entire JSON |
| `CORS_ORIGIN` | Yes | Your Vercel frontend URL, e.g. `https://your-app.vercel.app` |
| `ANTHROPIC_API_KEY` | If using AI | Your Anthropic key |
| `OPENAI_API_KEY` | If using OpenAI | Your OpenAI key |
| `GEMINI_API_KEY` | If using Gemini | Your Google AI key |
| `HIGGSFIELD_API_KEY` | If using Higgsfield | Your Higgsfield key |
| `CLOUDFLARE_IMAGE_WORKER_URL` | If using CF Worker | Your worker URL |
| `SENTRY_DSN` | Optional | Sentry → Project Settings → Client Keys |

**Paste `SERVICE_ACCOUNT_JSON` correctly** — Vercel handles multi-line JSON values properly, no base64 encoding needed. Paste the full content of the downloaded `.json` file as-is.

**4. Frontend environment variables**

In the frontend Vercel project → Settings → Environment Variables:

```
VITE_BACKEND=express
VITE_BACKEND_URL=https://your-api.vercel.app
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
(rest of VITE_FIREBASE_* vars)
```

**5. Deploy**

```bash
# From packages/vercel/
vercel --prod

# Or push to your connected branch — Vercel auto-deploys on push
```

**Local development**

Two modes — see [`packages/vercel/README.md`](../packages/vercel/README.md#local-development) for the full guide:

```bash
# Fast: run Express directly (no Vercel CLI needed)
cp packages/vercel/.env.example packages/vercel/.env  # fill in SERVICE_ACCOUNT_JSON
yarn workspace @pyrestack/vercel dev:local             # http://localhost:3001

# Faithful: simulate Vercel serverless locally
cd packages/vercel && vercel link && vercel env pull .env.local
yarn workspace @pyrestack/vercel dev                   # http://localhost:3000
```

**Timeout configuration**

Edit `packages/vercel/vercel.json` to change the limit:
```json
{
  "rewrites": [{ "source": "/(.*)", "destination": "/api/index" }],
  "functions": {
    "api/index.ts": {
      "maxDuration": 60
    }
  }
}
```

Set `maxDuration` to `300` on a Pro plan for long-running AI/video requests.

**Vercel Cron Jobs** (replaces `registerScheduled` on Cloud Functions):
```json
{
  "crons": [
    { "path": "/__scheduled/dailyCleanup", "schedule": "0 0 * * *" }
  ]
}
```

---

### Option 3 — Express on Railway

Railway runs your Express server as a persistent Node.js process — no cold starts, no timeout limits.

**1. Add a `Dockerfile` to `packages/functions/`** (or any backend package)

```dockerfile
FROM node:22-alpine
WORKDIR /app

COPY package.json yarn.lock .yarnrc.yml ./
COPY packages/shared/package.json packages/shared/
COPY packages/adapters/backend/express/package.json packages/adapters/backend/express/
COPY packages/functions/package.json packages/functions/

RUN corepack enable && yarn install --frozen-lockfile

COPY packages/shared/ packages/shared/
COPY packages/adapters/backend/express/ packages/adapters/backend/express/
COPY packages/functions/ packages/functions/

RUN yarn workspace @pyrestack/functions build

EXPOSE 8080
CMD ["node", "packages/functions/lib/index.js"]
```

**2. Connect to Railway**

```bash
# Install Railway CLI
npm install -g @railway/cli
railway login

# Create project and deploy
railway init
railway up
```

Or connect via GitHub: Railway Dashboard → New Project → Deploy from GitHub Repo → select your repo.

**3. Set environment variables in Railway**

In Railway Dashboard → your service → Variables:

```
SERVICE_ACCOUNT_JSON={"type":"service_account","project_id":"..."}
PORT=8080
NODE_ENV=production
ANTHROPIC_API_KEY=...          # if using AI
HIGGSFIELD_API_KEY=...         # if using Higgsfield
```

**4. Update frontend env**

```env
VITE_BACKEND=express
VITE_BACKEND_URL=https://your-service.up.railway.app
```

### Option 4 — Express on Render

Render's free tier spins down after 15 minutes of inactivity (first request after idle takes ~30s). Use the paid plan for a production API.

**1. Create a `render.yaml` in the repo root**

```yaml
services:
  - type: web
    name: pyrestack-api
    runtime: node
    rootDir: packages/functions
    buildCommand: cd ../.. && yarn install && yarn workspace @pyrestack/functions build
    startCommand: node lib/index.js
    envVars:
      - key: NODE_ENV
        value: production
      - key: SERVICE_ACCOUNT_JSON
        sync: false   # set manually in Render dashboard
      - key: PORT
        value: 8080
```

**2. Deploy**

Connect your GitHub repo in Render Dashboard → New Web Service → select repo → Render detects `render.yaml` automatically.

---

### Option 5 — Bun on Fly.io

Fly.io runs Bun natively in a VM — fast startup, global edge deployment, no Node.js required.

**1. Ensure your backend package uses `BunAdapter`**

```ts
// packages/functions/src/index.ts
import { BunAdapter } from '@pyrestack/adapter-bun';
import { initAdmin } from '../../shared/src/helpers/initAdmin';

initAdmin();
const adapter = new BunAdapter({
  verifyToken: (token) => admin.auth().verifyIdToken(token),
});

// ... callables ...

void adapter.start(parseInt(process.env.PORT ?? '8080'));
```

**2. Add a `Dockerfile`**

```dockerfile
FROM oven/bun:1 AS base
WORKDIR /app

COPY package.json bun.lockb .yarnrc.yml ./
COPY packages/shared/package.json packages/shared/
COPY packages/adapters/backend/bun/package.json packages/adapters/backend/bun/
COPY packages/functions/package.json packages/functions/

RUN bun install --frozen-lockfile

COPY packages/shared/ packages/shared/
COPY packages/adapters/backend/bun/ packages/adapters/backend/bun/
COPY packages/functions/ packages/functions/

EXPOSE 8080
CMD ["bun", "packages/functions/src/index.ts"]
```

Note: Bun runs TypeScript natively — no build step needed.

**3. Deploy to Fly.io**

```bash
# Install Fly CLI
curl -L https://fly.io/install.sh | sh

# Initialise (creates fly.toml)
fly launch --no-deploy

# Set secrets
fly secrets set SERVICE_ACCOUNT_JSON='{"type":"service_account",...}'
fly secrets set ANTHROPIC_API_KEY=sk-ant-...

# Deploy
fly deploy
```

`fly.toml` (auto-generated, adjust as needed):
```toml
app = "pyrestack-api"
primary_region = "sin"   # Singapore — adjust to your region

[http_service]
  internal_port = 8080
  force_https = true

[[vm]]
  memory = "256mb"
  cpu_kind = "shared"
  cpus = 1
```

---

## Service Account Setup

Cloud Functions uses ADC automatically. For every other runtime (Vercel, Express, Bun), you must provide a Firebase service account.

**Getting the service account JSON:**

1. Firebase Console → Project Settings (gear icon)
2. Service accounts tab
3. Click **Generate new private key** → Download the `.json` file
4. **Never commit this file to git**

**Providing it to your server:**

| Method | How |
|---|---|
| `SERVICE_ACCOUNT_JSON` | Paste the entire JSON string as an env var (recommended for secrets managers) |
| `SERVICE_ACCOUNT_PATH` | Path to the `.json` file on the server |
| `GOOGLE_APPLICATION_CREDENTIALS` | Standard ADC env var — picked up automatically |
| Platform ADC | Cloud Run, GKE, GCE — no configuration needed |

`initAdmin()` checks these in order and uses the first one it finds.

```bash
# Inline JSON (Vercel, Railway, Render, Fly.io secrets)
SERVICE_ACCOUNT_JSON='{"type":"service_account","project_id":"my-project","private_key_id":"...","private_key":"-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n","client_email":"firebase-adminsdk-xxxx@my-project.iam.gserviceaccount.com",...}'

# File path (Docker volumes, local development)
SERVICE_ACCOUNT_PATH=/run/secrets/firebase-sa.json
```

---

## Multi-Environment Setup

`.firebaserc` already has `default`, `dev`, and `prod` project aliases:

```json
{
  "projects": {
    "default": "my-project",
    "dev":     "my-project-dev",
    "prod":    "my-project-prod"
  }
}
```

```bash
# Switch active project
firebase use dev
firebase deploy --only functions

firebase use prod
firebase deploy
```

For Vercel, create separate projects per environment and use Vercel's built-in environment scoping (Production / Preview / Development).

---

## Environment Variables Reference

### Frontend (`packages/app/.env.local`)

| Variable | Required | Description |
|---|---|---|
| `VITE_FIREBASE_API_KEY` | Yes | Firebase web API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | Yes | `your-project.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | Yes | Firebase project ID |
| `VITE_FIREBASE_STORAGE_BUCKET` | Yes | `your-project.appspot.com` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Yes | FCM sender ID |
| `VITE_FIREBASE_APP_ID` | Yes | Firebase App ID |
| `VITE_AUTH_EMULATE` | Dev only | `yes` to use local Auth emulator |
| `VITE_FIRESTORE_EMULATE` | Dev only | `yes` to use local Firestore emulator |
| `VITE_FUNCTIONS_EMULATE` | Dev only | `yes` to use local Functions emulator |
| `VITE_BACKEND` | Yes | `cloud-functions` \| `express` \| `bun` |
| `VITE_BACKEND_URL` | If express/bun | Base URL of your Express/Bun server |
| `VITE_BACKEND_REGION` | If cloud-functions | Cloud Functions region (default: `us-central1`) |
| `VITE_SENTRY_DSN` | Optional | Sentry DSN for frontend error monitoring |

### Backend (any server-side runtime)

| Variable | Required | Description |
|---|---|---|
| `SERVICE_ACCOUNT_JSON` | Yes (non-CF) | Full Firebase service account JSON string |
| `SERVICE_ACCOUNT_PATH` | Alt to above | Path to service account `.json` file |
| `PORT` | Optional | HTTP port (default: 8080) |
| `CORS_ORIGIN` | Recommended | Allowed frontend origin(s) |
| `ANTHROPIC_API_KEY` | If using Claude | Anthropic API key |
| `OPENAI_API_KEY` | If using GPT/DALL-E | OpenAI API key |
| `GEMINI_API_KEY` | If using Gemini | Google AI API key |
| `HIGGSFIELD_API_KEY` | If using Higgsfield | Higgsfield image/video API key |
| `CLOUDFLARE_IMAGE_WORKER_URL` | If using CF Worker | Self-hosted worker URL |
| `CLOUDFLARE_IMAGE_WORKER_KEY` | Optional | Worker API key (if worker has `API_KEY` set) |
| `UPSTASH_REDIS_REST_URL` | If using Upstash | Upstash Redis REST URL |
| `UPSTASH_REDIS_REST_TOKEN` | If using Upstash | Upstash Redis token |
| `REDIS_URL` | If using native Redis | Redis connection URL (`redis://...`) |
| `SENTRY_DSN` | Optional | Sentry DSN for backend error monitoring |

---

## CI/CD — GitHub Actions

### Firebase (Cloud Functions + Hosting)

```yaml
# .github/workflows/deploy.yml
name: Deploy

on:
  push:
    branches: [main]

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: 22

      - name: Enable Corepack (Yarn 4)
        run: corepack enable

      - name: Install dependencies
        run: yarn install --frozen-lockfile

      - name: Build app
        run: yarn workspace @pyrestack/app build
        env:
          VITE_FIREBASE_API_KEY: ${{ secrets.VITE_FIREBASE_API_KEY }}
          VITE_FIREBASE_AUTH_DOMAIN: ${{ secrets.VITE_FIREBASE_AUTH_DOMAIN }}
          VITE_FIREBASE_PROJECT_ID: ${{ secrets.VITE_FIREBASE_PROJECT_ID }}
          VITE_FIREBASE_STORAGE_BUCKET: ${{ secrets.VITE_FIREBASE_STORAGE_BUCKET }}
          VITE_FIREBASE_MESSAGING_SENDER_ID: ${{ secrets.VITE_FIREBASE_MESSAGING_SENDER_ID }}
          VITE_FIREBASE_APP_ID: ${{ secrets.VITE_FIREBASE_APP_ID }}
          VITE_BACKEND: cloud-functions
          VITE_BACKEND_REGION: us-central1

      - name: Deploy to Firebase
        uses: FirebaseExtended/action-hosting-deploy@v0
        with:
          repoToken: ${{ secrets.GITHUB_TOKEN }}
          firebaseServiceAccount: ${{ secrets.FIREBASE_SERVICE_ACCOUNT }}
          channelId: live
          projectId: your-project-id
```

Add `FIREBASE_SERVICE_ACCOUNT` to GitHub Secrets: Firebase Console → Project Settings → Service Accounts → Generate new private key → paste JSON.

### Vercel (via Vercel CLI)

Vercel auto-deploys on push when connected to GitHub — no CI needed for most cases. For manual control:

```yaml
# .github/workflows/deploy-vercel.yml
name: Deploy to Vercel

on:
  push:
    branches: [main]

jobs:
  deploy-backend:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - name: Deploy API to Vercel
        run: npx vercel --prod --token ${{ secrets.VERCEL_TOKEN }} --cwd packages/vercel
        env:
          VERCEL_ORG_ID: ${{ secrets.VERCEL_ORG_ID }}
          VERCEL_PROJECT_ID: ${{ secrets.VERCEL_API_PROJECT_ID }}
```

Get `VERCEL_TOKEN` from Vercel Dashboard → Settings → Tokens. Get `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` from `.vercel/project.json` after running `vercel link` locally.

### Fly.io

```yaml
  deploy-bun:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: superfly/flyctl-actions/setup-flyctl@master
      - run: flyctl deploy --remote-only
        env:
          FLY_API_TOKEN: ${{ secrets.FLY_API_TOKEN }}
```

---

## Quick Reference

```bash
# ── Local development ──────────────────────────────────────────
yarn install
yarn functions:build
firebase emulators:start --import .emulator-data --export-on-exit .emulator-data
yarn dev                       # Vue app on :3000

# ── Cloud Functions + Firebase Hosting ─────────────────────────
yarn workspace @pyrestack/app build
firebase deploy                # builds functions + deploys everything

# ── Vercel (backend) ───────────────────────────────────────────
cd packages/vercel
vercel --prod

# ── Railway / Render (Express) ─────────────────────────────────
railway up                     # or: git push (auto-deploy from GitHub)

# ── Fly.io (Bun) ───────────────────────────────────────────────
fly deploy

# ── Type-check all packages ────────────────────────────────────
yarn workspace @pyrestack/shared tsc --noEmit
yarn workspace @pyrestack/agent type-check
yarn workspace @pyrestack/app type-check
yarn functions:build
```
