# Development Guide

## Prerequisites

| Tool | Version | Notes |
|------|---------|-------|
| Node.js | 22 | Required for Cloud Functions and Express adapter |
| Bun | latest | Required only if using the Bun/Hono adapter |
| Firebase CLI | latest | `npm install -g firebase-tools` |
| Yarn | 4 (Berry) | Managed via `packageManager` field in `package.json` |

## Initial Setup

```bash
# 1. Clone the repository
git clone <repo-url>
cd vue-firebase-express

# 2. Install all workspace dependencies
yarn install

# 3. Copy the env example and fill in your Firebase project values
cp packages/app/.env.example packages/app/.env.local
```

## Environment Variables

All frontend environment variables are prefixed with `VITE_` and live in `packages/app/.env.local`. For local emulator development, the values in `.env.example` work as-is.

| Variable | Description | Example / Default |
|----------|-------------|-------------------|
| `VITE_FIREBASE_API_KEY` | Firebase Web API key | `fake-api-key` (emulator) |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase Auth domain | `demo-project.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | Firebase project ID | `demo-project` |
| `VITE_FIREBASE_STORAGE_BUCKET` | GCS bucket name | `demo-project.appspot.com` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | FCM sender ID | `000000000000` |
| `VITE_FIREBASE_APP_ID` | Firebase App ID | `1:000000000000:web:0000000000000000` |
| `VITE_AUTH_EMULATE` | Set to `yes` to connect Auth to the local emulator (port 9099) | `yes` |
| `VITE_FIRESTORE_EMULATE` | Set to `yes` to connect Firestore to the local emulator (port 8080) | `yes` |
| `VITE_FUNCTIONS_EMULATE` | Set to `yes` to connect Cloud Functions to the local emulator (port 5001) | `yes` |
| `VITE_BACKEND` | Backend mode: `cloud-functions`, `express`, or `bun` | `cloud-functions` |
| `VITE_BACKEND_URL` | Base URL for Express or Bun backend | `http://localhost:8080` |
| `VITE_BACKEND_REGION` | Cloud Functions region | `us-central1` |

## Running Locally

### Vue app only

```bash
yarn dev
```

Starts the Vite dev server for `packages/app` on **port 3000**.

### Firebase emulators

```bash
firebase emulators:start --project demo-project
```

Starts all local Firebase emulators. Port assignments (from `firebase.json`):

| Emulator | Port |
|----------|------|
| Auth | 9099 |
| Firestore | 8080 |
| Cloud Functions | 5001 |
| Hosting (preview) | 5000 |
| Storage | 9199 |
| Emulator UI | 4000 |

`singleProjectMode` is enabled in `firebase.json`, which means the emulator accepts requests for the `demo-project` project ID without requiring a real Firebase project.

### App + emulators together

The root `package.json` provides a convenience script that builds functions first and then starts all emulators:

```bash
yarn emulators:start
```

This runs `yarn functions:build && firebase emulators:start --project demo-project`.

Alternatively, start the emulators in one terminal and the Vue dev server in another, with the emulator flags enabled in `.env.local`:

```bash
# .env.local
VITE_AUTH_EMULATE=yes
VITE_FIRESTORE_EMULATE=yes
VITE_FUNCTIONS_EMULATE=yes
```

Individual frontend packages also expose a `dev:emulate` script:

```bash
yarn workspace @vue-firebase-express/app dev:emulate
# equivalent: VITE_AUTH_EMULATE=yes VITE_FIRESTORE_EMULATE=yes vite
```

### Express or Bun backend

When using the Express or Bun adapter instead of Cloud Functions, start the backend server separately:

```bash
# Express
yarn <package-name>:dev       # runs: tsx watch src/index.ts

# Bun
yarn <package-name>:dev       # runs: bun --watch src/index.ts
```

Then point the frontend at it:

```bash
# packages/app/.env.local
VITE_BACKEND=express
VITE_BACKEND_URL=http://localhost:8080
```

The `<package-name>` matches the directory name under `packages/` and the scripts registered in the root `package.json` by `yarn scaffold`.

## Build & Deploy

### Frontend (Vite → Firebase Hosting)

```bash
# Build the app
yarn build

# Deploy to Firebase Hosting
firebase deploy --only hosting
```

`yarn build` runs `vue-tsc --noEmit` (type check) followed by `vite build`. The output goes to `packages/app/dist/`, which is the `public` directory configured in `firebase.json`.

### Cloud Functions (esbuild → Firebase Functions)

```bash
# Build functions
yarn functions:build

# Deploy to Firebase Functions
firebase deploy --only functions
```

`yarn functions:build` delegates to `packages/functions/build.mjs`, which uses esbuild to bundle `src/index.ts` into `lib/index.js` as CommonJS. The `firebase.json` `predeploy` hook runs this automatically when you run `firebase deploy --only functions`.

## Type Checking and Tests

```bash
# Type-check the shared package
yarn workspace @vue-firebase-express/shared tsc --noEmit

# Run shared package tests
yarn test:shared
# equivalent: yarn workspace @vue-firebase-express/shared vitest run
```

Type checking frontend packages uses `vue-tsc`:

```bash
yarn workspace @vue-firebase-express/app build  # includes type-check step
```

## Emulator Notes

- **Project ID**: Always use `demo-project` when running emulators locally. This is a special Firebase prefix that signals emulator-only operation and requires no real Firebase project.
- **`singleProjectMode`**: Configured in `firebase.json`. The emulator suite accepts requests for the `demo-project` ID even if no `.firebaserc` exists.
- **Data persistence**: By default, emulator data is held in memory and cleared on restart. To persist data across restarts, use `--import` and `--export-on-exit` flags:
  ```bash
  firebase emulators:start --project demo-project \
    --import ./emulator-data --export-on-exit ./emulator-data
  ```
- **Auth emulator**: The Vue app connects to `http://127.0.0.1:9099` when `VITE_AUTH_EMULATE=yes`. The `disableWarnings: true` option suppresses the emulator banner in the browser console.
- **Firestore and Functions emulators**: Connected lazily via dynamic imports in `packages/app/src/helpers/firebase.ts` to avoid loading Firestore/Functions SDKs until they are actually needed.
