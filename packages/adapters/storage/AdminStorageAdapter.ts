import type { AdminStoragePort } from '@vue-firebase-express/shared';

// firebase-admin is a peer dep — loaded at runtime only on the server
// eslint-disable-next-line @typescript-eslint/no-require-imports
const admin = require('firebase-admin') as typeof import('firebase-admin');

export interface AdminStorageAdapterOptions {
  /**
   * GCS bucket name. Defaults to the default storage bucket
   * from admin.storage().bucket().name — set via admin.initializeApp({ storageBucket: '...' }).
   */
  bucket?: string;
}

/**
 * Server-side Cloud Storage adapter using firebase-admin.
 * Use in Express/Bun/Cloud Functions for presigned URL generation and server-side uploads.
 *
 * Prerequisites:
 *   1. Call initAdmin() (or admin.initializeApp()) before instantiating this.
 *   2. Service account must have Storage Object Admin role, or
 *      Cloud Storage signed URL generation requires iam.serviceAccounts.signBlob permission.
 *
 * For Cloud Functions: permissions are automatic.
 * For Express/Bun: ensure GOOGLE_APPLICATION_CREDENTIALS is set or use a service account with the right IAM role.
 */
export class AdminStorageAdapter implements AdminStoragePort {
  private bucketName: string | undefined;

  constructor(options: AdminStorageAdapterOptions = {}) {
    this.bucketName = options.bucket;
  }

  private getBucket() {
    return admin.storage().bucket(this.bucketName);
  }

  /**
   * Returns a signed PUT URL for direct browser upload.
   * Browser sends: PUT <url> with Content-Type header and file body.
   * No server involvement during the upload — goes directly to GCS.
   */
  async getSignedUploadUrl(
    path: string,
    contentType: string,
    expiresInSeconds = 900,
  ): Promise<string> {
    const file = this.getBucket().file(path);
    const [url] = await file.getSignedUrl({
      action: 'write',
      version: 'v4',
      expires: Date.now() + expiresInSeconds * 1000,
      contentType,
    });
    return url;
  }

  /**
   * Returns a signed GET URL for direct browser download.
   * Use this for private files that should not be publicly readable.
   */
  async getSignedDownloadUrl(path: string, expiresInSeconds = 3600): Promise<string> {
    const file = this.getBucket().file(path);
    const [url] = await file.getSignedUrl({
      action: 'read',
      version: 'v4',
      expires: Date.now() + expiresInSeconds * 1000,
    });
    return url;
  }

  /**
   * Server-side upload from a Buffer (e.g. processed/resized image, generated PDF).
   * Returns a 1-hour signed download URL.
   */
  async upload(
    path: string,
    data: Buffer,
    contentType: string,
    metadata?: Record<string, string>,
  ): Promise<string> {
    const file = this.getBucket().file(path);
    await file.save(data, {
      contentType,
      metadata: metadata ? { metadata } : undefined,
    });
    const [url] = await file.getSignedUrl({
      action: 'read',
      version: 'v4',
      expires: Date.now() + 3600 * 1000,
    });
    return url;
  }

  async delete(path: string): Promise<void> {
    await this.getBucket().file(path).delete();
  }
}
