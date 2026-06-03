export interface UploadProgress {
  bytesTransferred: number;
  totalBytes: number;
  state: 'running' | 'paused' | 'success' | 'error' | 'canceled';
}

export type UploadProgressCallback = (progress: UploadProgress) => void;

export interface UploadTask {
  pause(): void;
  resume(): void;
  cancel(): void;
  /** Resolves with the public download URL when complete */
  result: Promise<string>;
}

export interface UploadOptions {
  metadata?: Record<string, string>;
  onProgress?: UploadProgressCallback;
}

/** Browser-side storage port. Implement with Firebase Storage, S3, R2, etc. */
export interface StoragePort {
  /** Simple one-shot upload. Returns download URL. */
  upload(path: string, file: File | Blob | ArrayBuffer, metadata?: Record<string, string>): Promise<string>;
  /** Resumable upload with progress callbacks. Use for files > 5 MB. */
  uploadResumable(path: string, file: File | Blob, options?: UploadOptions): UploadTask;
  getDownloadUrl(path: string): Promise<string>;
  delete(path: string): Promise<void>;
}

/**
 * Server-side storage port for admin operations.
 * Generates short-lived signed URLs for direct browser-to-GCS uploads/reads,
 * bypassing your server for the actual file transfer.
 *
 * Usage in a callable:
 *   adapter.registerCallable('getUploadUrl', (data: { path: string; contentType: string }, ctx) =>
 *     withAuth(ctx, async () => {
 *       const storage = new AdminStorageAdapter();
 *       return { url: await storage.getSignedUploadUrl(data.path, data.contentType) };
 *     }),
 *   );
 *
 * Then from the browser:
 *   const { url } = await getUploadUrl({ path: 'avatars/uid.jpg', contentType: 'image/jpeg' });
 *   await fetch(url, { method: 'PUT', body: file, headers: { 'Content-Type': 'image/jpeg' } });
 */
export interface AdminStoragePort {
  /** Signed URL for direct browser upload (PUT). Default 15 min. */
  getSignedUploadUrl(path: string, contentType: string, expiresInSeconds?: number): Promise<string>;
  /** Signed URL for direct browser download (GET). Default 1 hour. */
  getSignedDownloadUrl(path: string, expiresInSeconds?: number): Promise<string>;
  /** Server-side upload from a Buffer. Returns a signed read URL. */
  upload(path: string, data: Buffer, contentType: string, metadata?: Record<string, string>): Promise<string>;
  delete(path: string): Promise<void>;
}
