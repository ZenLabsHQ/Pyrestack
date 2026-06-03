/** Storage port. Implement with Firebase Storage, S3, R2, etc. */
export interface StoragePort {
  upload(
    path: string,
    file: File | Blob | ArrayBuffer,
    metadata?: Record<string, string>
  ): Promise<string>;
  getDownloadUrl(path: string): Promise<string>;
  delete(path: string): Promise<void>;
}
