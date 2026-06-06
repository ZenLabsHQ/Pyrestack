import { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { AdminStoragePort } from '@pyrestack/shared';

export interface S3StorageAdapterOptions {
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** AWS region. Defaults to 'us-east-1'. Ignored when endpoint is set (MinIO/R2/etc). */
  region?: string;
  /** Custom endpoint for S3-compatible providers (MinIO, Cloudflare R2, DigitalOcean Spaces, Backblaze B2). */
  endpoint?: string;
  /** Use path-style URLs (http://host/bucket/key). Required for MinIO; optional for others. */
  forcePathStyle?: boolean;
  /**
   * Base URL for files when the bucket has public read access.
   * When set, getSignedDownloadUrl() returns a plain cacheable URL instead of a presigned one.
   *
   * Examples:
   *   MinIO public bucket:      'http://localhost:9000/my-bucket'
   *   Cloudflare R2 public URL: 'https://pub-abc123.r2.dev'
   *   DigitalOcean Spaces CDN:  'https://my-bucket.nyc3.cdn.digitaloceanspaces.com'
   */
  publicUrlBase?: string;
}

/**
 * S3-compatible server-side storage adapter (AWS S3, MinIO, Cloudflare R2, DO Spaces, Backblaze B2).
 * Implements AdminStoragePort — use on the server only.
 *
 * Browser upload pattern (same as AdminStorageAdapter for GCS):
 *   1. Server calls getSignedUploadUrl() and returns the URL to the browser.
 *   2. Browser does: fetch(url, { method: 'PUT', body: file, headers: { 'Content-Type': type } })
 *
 * MinIO local dev example:
 *   new S3StorageAdapter({
 *     bucket: 'my-bucket',
 *     endpoint: 'http://localhost:9000',
 *     forcePathStyle: true,
 *     accessKeyId: 'minioadmin',
 *     secretAccessKey: 'minioadmin',
 *     publicUrlBase: 'http://localhost:9000/my-bucket',  // if bucket is public
 *   })
 *
 * AWS S3 example:
 *   new S3StorageAdapter({
 *     bucket: 'my-bucket',
 *     region: 'us-east-1',
 *     accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
 *     secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
 *   })
 */
export class S3StorageAdapter implements AdminStoragePort {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly publicUrlBase: string | undefined;

  constructor(options: S3StorageAdapterOptions) {
    this.bucket = options.bucket;
    this.publicUrlBase = options.publicUrlBase?.replace(/\/$/, '');
    this.client = new S3Client({
      region: options.region ?? 'us-east-1',
      endpoint: options.endpoint,
      forcePathStyle: options.forcePathStyle,
      credentials: {
        accessKeyId: options.accessKeyId,
        secretAccessKey: options.secretAccessKey,
      },
    });
  }

  /** Presigned PUT URL for direct browser-to-S3 upload. Default 15 min. */
  async getSignedUploadUrl(path: string, contentType: string, expiresInSeconds = 900): Promise<string> {
    const command = new PutObjectCommand({ Bucket: this.bucket, Key: path, ContentType: contentType });
    return getSignedUrl(this.client, command, { expiresIn: expiresInSeconds });
  }

  /**
   * Returns a download URL for the object.
   * If publicUrlBase is set, returns a plain cacheable URL — no expiry, no signing.
   * Otherwise returns a presigned GET URL (default 1 hour).
   */
  async getSignedDownloadUrl(path: string, expiresInSeconds = 3600): Promise<string> {
    if (this.publicUrlBase) {
      return `${this.publicUrlBase}/${path}`;
    }
    const command = new GetObjectCommand({ Bucket: this.bucket, Key: path });
    return getSignedUrl(this.client, command, { expiresIn: expiresInSeconds });
  }

  /** Server-side upload from a Buffer. Returns a download URL (presigned or public). */
  async upload(
    path: string,
    data: Buffer,
    contentType: string,
    metadata?: Record<string, string>,
  ): Promise<string> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: path,
        Body: data,
        ContentType: contentType,
        Metadata: metadata,
      }),
    );
    return this.getSignedDownloadUrl(path);
  }

  async delete(path: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: path }));
  }
}
