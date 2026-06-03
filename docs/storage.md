# Storage

## Two Storage Patterns

| | `FirebaseStorageAdapter` | `AdminStorageAdapter` |
|---|---|---|
| Runs on | Browser | Server (Cloud Functions, Express, Bun) |
| Implements | `StoragePort` | `AdminStoragePort` |
| Package | `packages/adapters/storage/FirebaseStorageAdapter.ts` | `packages/adapters/storage/AdminStorageAdapter.ts` |
| SDK | `firebase/storage` (JS SDK) | `firebase-admin` (peer dep) |
| Use case | Direct browser → Firebase Storage upload | Presigned URL generation; server-side upload from Buffer |

Import the browser adapter from your frontend code; import the server adapter in Cloud Function handlers (using a relative import, not the shared barrel, to avoid bundling `firebase-admin`).

---

## Simple Upload vs Resumable Upload

### Simple upload — `upload()`

One-shot: sends all bytes in a single request. Returns the public download URL when done.

```ts
// StoragePort.upload(path, file, metadata?)
const url = await storage.upload(
  `avatars/${uid}.jpg`,
  file,                          // File | Blob | ArrayBuffer
  { contentType: 'image/jpeg' }, // optional custom metadata
);
// url is the Firebase Storage public download URL
```

Use when:
- File is under ~5 MB.
- You do not need progress feedback.
- Network loss means restarting from scratch is acceptable.

### Resumable upload — `uploadResumable()`

Firebase SDK handles chunking automatically. Returns an `UploadTask` that exposes pause/resume/cancel and a `result` promise.

```ts
// StoragePort.uploadResumable(path, file, options?)
const task = storage.uploadResumable(`videos/${uid}/${file.name}`, file, {
  onProgress: ({ bytesTransferred, totalBytes, state }) => {
    progress.value = Math.round((bytesTransferred / totalBytes) * 100);
    uploadState.value = state; // 'running' | 'paused' | 'success' | 'error' | 'canceled'
  },
});

const downloadUrl = await task.result;
```

Use when:
- File is over ~5 MB.
- You want to show a progress bar.
- You need pause/resume support (e.g., mobile app going offline).

---

## Resumable Upload with Progress Bar

Full Vue 3 example:

```vue
<script setup lang="ts">
import { ref } from 'vue';
import { FirebaseStorageAdapter } from '@vue-firebase-express/adapter-firebase-storage';
import type { UploadTask } from '@vue-firebase-express/shared';
import { firebaseApp } from '../firebase';  // your initialized FirebaseApp

const storage = new FirebaseStorageAdapter(firebaseApp);

const progress = ref(0);
const state = ref<'idle' | 'running' | 'paused' | 'success' | 'error' | 'canceled'>('idle');
const downloadUrl = ref<string | null>(null);
let activeTask: UploadTask | null = null;

async function startUpload(file: File) {
  state.value = 'running';
  activeTask = storage.uploadResumable(`uploads/${file.name}`, file, {
    onProgress: (p) => {
      progress.value = Math.round((p.bytesTransferred / p.totalBytes) * 100);
      state.value = p.state as typeof state.value;
    },
  });

  try {
    downloadUrl.value = await activeTask.result;
    state.value = 'success';
  } catch {
    state.value = 'error';
  }
}

function pause()  { activeTask?.pause(); }
function resume() { activeTask?.resume(); }
function cancel() { activeTask?.cancel(); }
</script>

<template>
  <input type="file" @change="e => startUpload((e.target as HTMLInputElement).files![0])" />
  <progress :value="progress" max="100" />
  <span>{{ progress }}% — {{ state }}</span>
  <button @click="pause"  :disabled="state !== 'running'">Pause</button>
  <button @click="resume" :disabled="state !== 'paused'">Resume</button>
  <button @click="cancel" :disabled="state === 'idle' || state === 'success'">Cancel</button>
</template>
```

`UploadTask.result` is a Promise that resolves with the download URL on success and rejects on cancellation or error.

---

## Presigned URL Flow

For private files or when you want to skip proxying file bytes through your server, generate a short-lived signed URL server-side and let the browser upload directly to GCS.

```mermaid
sequenceDiagram
    participant Browser
    participant Server as Cloud Function / Express
    participant GCS as Google Cloud Storage

    Browser->>Server: callable getUploadUrl({ path, contentType })
    Note over Server: AdminStorageAdapter.getSignedUploadUrl()
    Server-->>Browser: { url } (signed PUT URL, 15 min TTL)
    Browser->>GCS: PUT <url>\nContent-Type: image/jpeg\nBody: <file bytes>
    Note over Browser,GCS: Server is NOT involved in the transfer
    GCS-->>Browser: 200 OK
    Browser->>Server: (optional) callable confirmUpload({ path })
```

No file bytes pass through your server — GCS receives them directly from the browser.

---

## Code Example: Presigned Upload URL

### Server side (Cloud Function callable)

```ts
// packages/functions/src/index.ts
import { AdminStorageAdapter } from '../../adapters/storage/AdminStorageAdapter';

adapter.registerCallable(
  'getUploadUrl',
  (data: { path: string; contentType: string }, ctx) =>
    withAuth(ctx, async () => {
      const storage = new AdminStorageAdapter(); // uses default storage bucket
      const url = await storage.getSignedUploadUrl(
        data.path,
        data.contentType,
        900, // 15 minutes in seconds (default)
      );
      return { url };
    }),
);

// Optionally: callable to generate a signed read URL for private files
adapter.registerCallable(
  'getDownloadUrl',
  (data: { path: string }, ctx) =>
    withAuth(ctx, async () => {
      const storage = new AdminStorageAdapter();
      const url = await storage.getSignedDownloadUrl(data.path, 3600); // 1 hour
      return { url };
    }),
);
```

### Browser side (Vue component)

```ts
// packages/app/src/helpers/api.ts
import { createCaller, apiConfigFromEnv } from '@shared/helpers/api';
const config = apiConfigFromEnv(import.meta.env);

export const getUploadUrl = createCaller<
  { path: string; contentType: string },
  { url: string }
>('getUploadUrl', config);

export const getDownloadUrl = createCaller<
  { path: string },
  { url: string }
>('getDownloadUrl', config);
```

```ts
// In a Vue component
import { getUploadUrl } from '../helpers/api';

async function uploadAvatar(file: File) {
  const path = `avatars/${currentUser.uid}.jpg`;

  // 1. Get a signed PUT URL from the server
  const { url } = await getUploadUrl({ path, contentType: 'image/jpeg' });

  // 2. Upload directly to GCS — no server involvement
  await fetch(url, {
    method: 'PUT',
    body: file,
    headers: { 'Content-Type': 'image/jpeg' },
  });

  // 3. Optionally save the path in Firestore for later retrieval
  await userDb.update(currentUser.uid, { avatarPath: path });
}
```

---

## When to Use Presigned vs Direct Upload

| Scenario | Recommendation |
|---|---|
| Public avatar / small image (< 5 MB) | `FirebaseStorageAdapter.upload()` — simplest path |
| Large file (video, archive) where upload can be paused | `FirebaseStorageAdapter.uploadResumable()` |
| Private file that should never be publicly accessible | Presigned URL for upload + `getSignedDownloadUrl` for read |
| You need to enforce server-side validation before accepting a file | Use presigned URL: validate in the callable before issuing the URL |
| You need to process/resize the file on the server | `AdminStorageAdapter.upload(path, buffer, contentType)` — server uploads from a Buffer after processing |
| Webhook or server-generated files (PDFs, exports) | `AdminStorageAdapter.upload()` — returns a 1-hour signed read URL |

### IAM requirements for `AdminStorageAdapter`

- **Cloud Functions**: permissions are automatic (default service account has Storage Object Admin).
- **Express / Bun**: the service account needs `Storage Object Admin` for `upload()`/`delete()` and `iam.serviceAccounts.signBlob` for signed URL generation. Set credentials via `GOOGLE_APPLICATION_CREDENTIALS`, `SERVICE_ACCOUNT_JSON`, or `SERVICE_ACCOUNT_PATH` and call `initAdmin()` before instantiating the adapter.
