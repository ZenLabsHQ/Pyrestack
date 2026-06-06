# Storage

## Adapter Overview

| | `FirebaseStorageAdapter` | `AdminStorageAdapter` | `S3StorageAdapter` |
|---|---|---|---|
| Runs on | Browser | Server | Server |
| Implements | `StoragePort` | `AdminStoragePort` | `AdminStoragePort` |
| Package | `@pyrestack/adapter-firebase-storage` | `@pyrestack/adapter-firebase-storage/admin` | `@pyrestack/adapter-s3-storage` |
| SDK | `firebase/storage` | `firebase-admin` | `@aws-sdk/client-s3` |
| Backend | Google Cloud Storage | Google Cloud Storage | S3-compatible (AWS, MinIO, R2, DO Spaces, B2) |
| Use case | Direct browser → GCS upload | Presigned URL generation; server-side Buffer upload | Same, but for any S3-compatible provider |

Import browser adapters in frontend code. Import server adapters only in server-side code (to avoid bundling server SDKs into browser builds).

---

## S3-Compatible Storage

Use `S3StorageAdapter` when you cannot use Firebase Storage — Spark plan restriction, self-hosted infrastructure, or when your project already uses AWS or an S3-compatible object store.

It implements `AdminStoragePort`, so the browser upload flow is identical to `AdminStorageAdapter`: the server generates a presigned URL and the browser uploads directly — no file bytes pass through your server.

### Supported providers

| Provider | Notes |
|---|---|
| AWS S3 | Set `region`, use IAM credentials |
| MinIO | Set `endpoint`, `forcePathStyle: true` |
| Cloudflare R2 | Set `endpoint` to `https://<account>.r2.cloudflarestorage.com` |
| DigitalOcean Spaces | Set `endpoint` to `https://<region>.digitaloceanspaces.com` |
| Backblaze B2 | Set `endpoint` to the S3-compatible endpoint from the B2 dashboard |
| Any S3-compatible API | Set `endpoint` and optionally `forcePathStyle` |

### Install

```bash
# in the package that uses it (functions, express server, etc.)
yarn workspace @pyrestack/functions add @aws-sdk/client-s3 @aws-sdk/s3-request-presigner
```

### Provider configuration

**MinIO (local dev)**

```ts
import { S3StorageAdapter } from '../../adapters/storage-s3/S3StorageAdapter';

const storage = new S3StorageAdapter({
  bucket: 'my-bucket',
  endpoint: 'http://localhost:9000',
  forcePathStyle: true,             // required for MinIO
  accessKeyId: process.env.MINIO_ACCESS_KEY!,
  secretAccessKey: process.env.MINIO_SECRET_KEY!,
  publicUrlBase: 'http://localhost:9000/my-bucket',  // omit for private buckets
});
```

**AWS S3**

```ts
const storage = new S3StorageAdapter({
  bucket: 'my-bucket',
  region: 'us-east-1',
  accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
});
```

**Cloudflare R2**

```ts
const storage = new S3StorageAdapter({
  bucket: 'my-bucket',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  accessKeyId: process.env.R2_ACCESS_KEY_ID!,
  secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
  publicUrlBase: 'https://pub-abc123.r2.dev',  // if R2 public access is enabled
});
```

**DigitalOcean Spaces**

```ts
const storage = new S3StorageAdapter({
  bucket: 'my-bucket',
  region: 'nyc3',
  endpoint: 'https://nyc3.digitaloceanspaces.com',
  accessKeyId: process.env.DO_SPACES_KEY!,
  secretAccessKey: process.env.DO_SPACES_SECRET!,
  publicUrlBase: 'https://my-bucket.nyc3.cdn.digitaloceanspaces.com',  // CDN URL
});
```

### `publicUrlBase` option

When a bucket has **public read access**, set `publicUrlBase` to skip presigning entirely. `getSignedDownloadUrl()` returns a plain URL — no expiry, no AWS request overhead, and the URL is CDN-cacheable.

```ts
// private bucket — returns a time-limited presigned GET URL
storage.getSignedDownloadUrl('avatars/uid.jpg')
// → https://my-bucket.s3.amazonaws.com/avatars/uid.jpg?X-Amz-Signature=...

// public bucket — returns a stable plain URL
storage.getSignedDownloadUrl('avatars/uid.jpg')
// → https://my-bucket.nyc3.cdn.digitaloceanspaces.com/avatars/uid.jpg
```

### Code example: presigned upload callable

**Server (Express / Cloud Functions / Bun)**

```ts
import { S3StorageAdapter } from '../../adapters/storage-s3/S3StorageAdapter';

const storage = new S3StorageAdapter({
  bucket: process.env.S3_BUCKET!,
  endpoint: process.env.S3_ENDPOINT,        // omit for AWS
  forcePathStyle: process.env.S3_ENDPOINT !== undefined,
  accessKeyId: process.env.S3_ACCESS_KEY_ID!,
  secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
  publicUrlBase: process.env.S3_PUBLIC_URL, // optional
});

adapter.registerCallable(
  'getUploadUrl',
  (data: { path: string; contentType: string }, ctx) =>
    withAuth(ctx, async () => ({
      url: await storage.getSignedUploadUrl(data.path, data.contentType),
    })),
);

adapter.registerCallable(
  'getDownloadUrl',
  (data: { path: string }, ctx) =>
    withAuth(ctx, async () => ({
      url: await storage.getSignedDownloadUrl(data.path),
    })),
);
```

**Browser (same as GCS)**

```ts
async function uploadAvatar(file: File) {
  const path = `avatars/${currentUser.uid}.jpg`;

  // 1. Get presigned PUT URL from server
  const { url } = await getUploadUrl({ path, contentType: 'image/jpeg' });

  // 2. PUT directly to S3 — server is not in the loop
  await fetch(url, {
    method: 'PUT',
    body: file,
    headers: { 'Content-Type': 'image/jpeg' },
  });

  // 3. Save path in Firestore for later retrieval
  await userDb.update(currentUser.uid, { avatarPath: path });
}
```

### Required IAM permissions (AWS S3)

The IAM user or role needs:

```json
{
  "Effect": "Allow",
  "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
  "Resource": "arn:aws:s3:::my-bucket/*"
}
```

Presigned URLs (`getSignedUploadUrl`, `getSignedDownloadUrl`) are generated locally by the SDK using the credentials — no additional IAM permission is needed beyond `s3:PutObject` / `s3:GetObject` on the relevant objects.

### Environment variables reference

```env
S3_BUCKET=my-bucket
S3_REGION=us-east-1                   # omit when using a custom endpoint
S3_ENDPOINT=http://localhost:9000     # MinIO, R2, Spaces, B2 — omit for AWS
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
S3_PUBLIC_URL=http://localhost:9000/my-bucket  # optional, for public buckets
```

---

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
import { FirebaseStorageAdapter } from '@pyrestack/adapter-firebase-storage';
import type { UploadTask } from '@pyrestack/shared';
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
| Public avatar / small image (< 5 MB), on Firebase plan | `FirebaseStorageAdapter.upload()` — simplest path |
| Large file (video, archive) where upload can be paused | `FirebaseStorageAdapter.uploadResumable()` |
| Private file that should never be publicly accessible | Presigned URL for upload + `getSignedDownloadUrl` for read |
| You need to enforce server-side validation before accepting a file | Use presigned URL: validate in the callable before issuing the URL |
| You need to process/resize the file on the server | `AdminStorageAdapter.upload()` or `S3StorageAdapter.upload()` — server uploads from a Buffer after processing |
| Webhook or server-generated files (PDFs, exports) | `AdminStorageAdapter.upload()` or `S3StorageAdapter.upload()` — returns a signed read URL |
| Firebase Spark plan, self-hosted, or already using AWS/MinIO/R2 | `S3StorageAdapter` — drop-in replacement for `AdminStorageAdapter` |

### IAM requirements for `AdminStorageAdapter` (GCS)

- **Cloud Functions**: permissions are automatic (default service account has Storage Object Admin).
- **Express / Bun**: the service account needs `Storage Object Admin` for `upload()`/`delete()` and `iam.serviceAccounts.signBlob` for signed URL generation. Set credentials via `GOOGLE_APPLICATION_CREDENTIALS`, `SERVICE_ACCOUNT_JSON`, or `SERVICE_ACCOUNT_PATH` and call `initAdmin()` before instantiating the adapter.

### IAM requirements for `S3StorageAdapter`

See the [S3 IAM permissions section](#required-iam-permissions-aws-s3) above. For MinIO, any valid access key/secret pair with bucket permissions works — no IAM policy syntax required.
