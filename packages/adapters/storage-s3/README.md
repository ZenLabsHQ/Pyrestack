# @pyrestack/adapter-s3-storage

S3-compatible server-side storage adapter implementing `AdminStoragePort`.

Works with **AWS S3, MinIO, Cloudflare R2, DigitalOcean Spaces, Backblaze B2**, and any other S3-compatible object store. Use this when Firebase Storage is unavailable (Spark plan) or when your stack already runs on AWS or self-hosted infrastructure.

## When to choose this adapter

- Firebase Spark plan: Firebase Storage requires Blaze (pay-as-you-go)
- Self-hosted: MinIO on your own server or Kubernetes cluster
- AWS-native: you already have S3 buckets and IAM credentials
- Cloudflare stack: R2 has no egress fees and integrates with Workers/Pages
- Drop-in replacement: same `AdminStoragePort` interface as `AdminStorageAdapter` (GCS) — swap without changing callables or browser code

## Install

Add the AWS SDK packages to the server package that will use this adapter:

```bash
yarn workspace @pyrestack/functions add @aws-sdk/client-s3 @aws-sdk/s3-request-presigner
# or for Express / Bun:
yarn workspace @pyrestack/my-api add @aws-sdk/client-s3 @aws-sdk/s3-request-presigner
```

## Quick start

```ts
import { S3StorageAdapter } from '../../adapters/storage-s3/S3StorageAdapter';

const storage = new S3StorageAdapter({
  bucket: process.env.S3_BUCKET!,
  region: process.env.S3_REGION ?? 'us-east-1',
  accessKeyId: process.env.S3_ACCESS_KEY_ID!,
  secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
  // endpoint and forcePathStyle only needed for non-AWS providers
  endpoint: process.env.S3_ENDPOINT,
  forcePathStyle: !!process.env.S3_ENDPOINT,
  publicUrlBase: process.env.S3_PUBLIC_URL,
});

// Presigned upload URL — browser PUTs directly
const uploadUrl = await storage.getSignedUploadUrl('avatars/uid.jpg', 'image/jpeg');

// Presigned download URL — or plain URL if publicUrlBase is set
const downloadUrl = await storage.getSignedDownloadUrl('avatars/uid.jpg');

// Server-side upload from Buffer
const readUrl = await storage.upload('reports/jan.pdf', buffer, 'application/pdf');

// Delete
await storage.delete('avatars/uid.jpg');
```

## Provider configuration

### MinIO (local development)

Run MinIO with Docker:

```bash
docker run -p 9000:9000 -p 9001:9001 \
  -e MINIO_ROOT_USER=minioadmin \
  -e MINIO_ROOT_PASSWORD=minioadmin \
  quay.io/minio/minio server /data --console-address ':9001'
```

Create a bucket via the MinIO console at `http://localhost:9001`, then:

```ts
const storage = new S3StorageAdapter({
  bucket: 'my-bucket',
  endpoint: 'http://localhost:9000',
  forcePathStyle: true,           // required — MinIO does not support virtual-hosted-style
  accessKeyId: 'minioadmin',
  secretAccessKey: 'minioadmin',
  // set publicUrlBase only if the bucket policy is set to public read
  publicUrlBase: 'http://localhost:9000/my-bucket',
});
```

`.env.local`:

```env
S3_BUCKET=my-bucket
S3_ENDPOINT=http://localhost:9000
S3_ACCESS_KEY_ID=minioadmin
S3_SECRET_ACCESS_KEY=minioadmin
S3_PUBLIC_URL=http://localhost:9000/my-bucket
```

### AWS S3

```ts
const storage = new S3StorageAdapter({
  bucket: 'my-bucket',
  region: 'us-east-1',
  accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
});
```

Minimal IAM policy for the credentials:

```json
{
  "Effect": "Allow",
  "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
  "Resource": "arn:aws:s3:::my-bucket/*"
}
```

### Cloudflare R2

R2 has no egress fees and supports the S3 API. Generate an API token at **Cloudflare dashboard → R2 → Manage R2 API Tokens**.

```ts
const storage = new S3StorageAdapter({
  bucket: 'my-bucket',
  endpoint: `https://${process.env.CF_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  accessKeyId: process.env.R2_ACCESS_KEY_ID!,
  secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
  // R2 requires no region, but the SDK needs a value — 'auto' works
  region: 'auto',
  // if R2 public access is enabled, skip presigning reads:
  publicUrlBase: process.env.R2_PUBLIC_URL,
});
```

### DigitalOcean Spaces

```ts
const storage = new S3StorageAdapter({
  bucket: 'my-bucket',
  region: 'nyc3',
  endpoint: 'https://nyc3.digitaloceanspaces.com',
  accessKeyId: process.env.DO_SPACES_KEY!,
  secretAccessKey: process.env.DO_SPACES_SECRET!,
  // optional CDN URL for public files
  publicUrlBase: 'https://my-bucket.nyc3.cdn.digitaloceanspaces.com',
});
```

### Backblaze B2

Enable the S3-compatible API in B2 settings. Use the **Application Key**, not the Master Key.

```ts
const storage = new S3StorageAdapter({
  bucket: 'my-bucket',
  region: 'us-west-004',          // from your B2 bucket details
  endpoint: 'https://s3.us-west-004.backblazeb2.com',
  accessKeyId: process.env.B2_KEY_ID!,
  secretAccessKey: process.env.B2_APP_KEY!,
});
```

## Browser upload flow

The browser never holds S3 credentials. The server generates a presigned URL and the browser PUTs directly:

```mermaid
sequenceDiagram
    participant Browser
    participant Server as Express / Cloud Function
    participant S3 as S3-compatible store

    Browser->>Server: callable getUploadUrl({ path, contentType })
    Note over Server: S3StorageAdapter.getSignedUploadUrl()
    Server-->>Browser: { url } (presigned PUT, 15 min TTL)
    Browser->>S3: PUT <url>\nContent-Type: image/jpeg\nBody: <bytes>
    Note over Browser,S3: Server is NOT involved in the transfer
    S3-->>Browser: 200 OK
```

**Server callable:**

```ts
adapter.registerCallable(
  'getUploadUrl',
  (data: { path: string; contentType: string }, ctx) =>
    withAuth(ctx, async () => ({
      url: await storage.getSignedUploadUrl(data.path, data.contentType),
    })),
);
```

**Browser:**

```ts
const { url } = await getUploadUrl({ path: `avatars/${uid}.jpg`, contentType: 'image/jpeg' });

await fetch(url, {
  method: 'PUT',
  body: file,
  headers: { 'Content-Type': 'image/jpeg' },
});
```

## CORS configuration

For presigned PUT from the browser to work, the bucket must allow `PUT` from your app's origin.

**AWS S3** — set via the AWS console or CLI:

```json
[{
  "AllowedOrigins": ["https://your-app.com"],
  "AllowedMethods": ["PUT", "GET"],
  "AllowedHeaders": ["Content-Type"],
  "MaxAgeSeconds": 3000
}]
```

**MinIO** — set via `mc` CLI:

```bash
mc anonymous set download myminio/my-bucket  # for public buckets
# For CORS: use mc admin or MinIO console → Bucket → Summary → CORS rules
```

**Cloudflare R2** — set in the R2 dashboard under **CORS Policy**.

## Options reference

| Option | Type | Required | Default | Description |
|---|---|---|---|---|
| `bucket` | `string` | ✓ | — | Bucket name |
| `accessKeyId` | `string` | ✓ | — | Access key ID |
| `secretAccessKey` | `string` | ✓ | — | Secret access key |
| `region` | `string` | | `'us-east-1'` | AWS region. Ignored by most non-AWS providers. |
| `endpoint` | `string` | | — | Custom endpoint URL. Required for MinIO, R2, Spaces, B2. |
| `forcePathStyle` | `boolean` | | `false` | Use `http://host/bucket/key` instead of `http://bucket.host/key`. Required for MinIO. |
| `publicUrlBase` | `string` | | — | Base URL for public buckets. When set, `getSignedDownloadUrl()` returns a plain URL — no expiry, CDN-cacheable. |

## Environment variables reference

```env
S3_BUCKET=my-bucket
S3_REGION=us-east-1               # omit when using a custom endpoint
S3_ENDPOINT=http://localhost:9000  # MinIO, R2, Spaces, B2 — omit for AWS
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
S3_PUBLIC_URL=                    # optional — enables plain URLs for public buckets
```
