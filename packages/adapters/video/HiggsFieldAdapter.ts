/**
 * Higgsfield AI video generation adapter.
 * Supports text-to-video and image-to-video with models: seadream, kling, nano, banana.
 *
 * No extra packages needed — uses native fetch.
 * Env var: HIGGSFIELD_API_KEY
 *
 * Note: generate() polls until the job completes (30–120s typical).
 * For Cloud Functions (9-min limit) consider a two-step approach:
 *   1. startJob() → return jobId to the client
 *   2. expose a separate pollJob(jobId) endpoint the client calls
 */
import type { VideoGenerationPort, VideoGenerationOptions, GeneratedVideo } from '@vue-firebase-express/shared';

export type HiggsFieldModel = 'seadream' | 'kling' | 'nano' | 'banana';

export interface HiggsFieldAdapterOptions {
  apiKey: string;
  /**
   * Default model when none is specified in generate() options.
   * Default: 'seadream'
   */
  defaultModel?: HiggsFieldModel | string;
  /**
   * Base URL of the Higgsfield API.
   * Default: 'https://api.higgsfield.ai/v1'
   */
  baseUrl?: string;
  /**
   * How often to poll for job completion, in milliseconds.
   * Default: 3000
   */
  pollIntervalMs?: number;
  /**
   * Maximum time to wait for a job to complete, in milliseconds.
   * Throws if exceeded. Default: 300_000 (5 minutes)
   */
  timeoutMs?: number;
}

interface SubmitResponse {
  id: string;
  status: string;
}

interface StatusResponse {
  id: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  url?: string;
  duration?: number;
  error?: string;
}

export class HiggsFieldAdapter implements VideoGenerationPort {
  private readonly apiKey: string;
  private readonly defaultModel: string;
  private readonly baseUrl: string;
  private readonly pollIntervalMs: number;
  private readonly timeoutMs: number;

  constructor(options: HiggsFieldAdapterOptions) {
    this.apiKey = options.apiKey;
    this.defaultModel = options.defaultModel ?? 'seadream';
    this.baseUrl = (options.baseUrl ?? 'https://api.higgsfield.ai/v1').replace(/\/$/, '');
    this.pollIntervalMs = options.pollIntervalMs ?? 3000;
    this.timeoutMs = options.timeoutMs ?? 300_000;
  }

  async generate(prompt: string, options?: VideoGenerationOptions): Promise<GeneratedVideo> {
    const model = options?.model ?? this.defaultModel;
    const job = await this.submitJob(prompt, model, options);
    return this.waitForCompletion(job.id, model);
  }

  /**
   * Submit a generation job and return immediately with the job ID.
   * Use this for a non-blocking two-step pattern in serverless environments.
   */
  async startJob(prompt: string, options?: VideoGenerationOptions): Promise<string> {
    const model = options?.model ?? this.defaultModel;
    const job = await this.submitJob(prompt, model, options);
    return job.id;
  }

  /**
   * Poll a job by ID until it completes or fails.
   * Use in combination with startJob() for a two-step serverless pattern.
   */
  async pollJob(jobId: string, model?: string): Promise<GeneratedVideo> {
    return this.waitForCompletion(jobId, model ?? this.defaultModel);
  }

  private async submitJob(
    prompt: string,
    model: string,
    options?: VideoGenerationOptions,
  ): Promise<SubmitResponse> {
    const body: Record<string, unknown> = { prompt, model };
    if (options?.duration !== undefined) body.duration = options.duration;
    if (options?.aspectRatio !== undefined) body.aspect_ratio = options.aspectRatio;
    if (options?.fps !== undefined) body.fps = options.fps;
    if (options?.referenceImage !== undefined) {
      body.reference_image = await encodeImage(options.referenceImage, options.mimeType);
    }

    const res = await fetch(`${this.baseUrl}/video/generate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`[HiggsField] Submit failed (${res.status}): ${text}`);
    }

    return res.json() as Promise<SubmitResponse>;
  }

  private async waitForCompletion(jobId: string, model: string): Promise<GeneratedVideo> {
    const deadline = Date.now() + this.timeoutMs;

    while (Date.now() < deadline) {
      const status = await this.getJobStatus(jobId);

      if (status.status === 'completed') {
        if (!status.url) throw new Error(`[HiggsField] Job ${jobId} completed but returned no URL`);
        return { url: status.url, duration: status.duration, model };
      }

      if (status.status === 'failed') {
        throw new Error(`[HiggsField] Job ${jobId} failed: ${status.error ?? 'unknown error'}`);
      }

      await sleep(this.pollIntervalMs);
    }

    throw new Error(`[HiggsField] Job ${jobId} timed out after ${this.timeoutMs}ms`);
  }

  private async getJobStatus(jobId: string): Promise<StatusResponse> {
    const res = await fetch(`${this.baseUrl}/video/${jobId}`, {
      headers: { Authorization: `Bearer ${this.apiKey}` },
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`[HiggsField] Status check failed (${res.status}): ${text}`);
    }

    return res.json() as Promise<StatusResponse>;
  }
}

async function encodeImage(image: string | URL | Uint8Array, mimeType?: string): Promise<string> {
  if (image instanceof URL) return image.href;
  if (typeof image === 'string') return image;
  // Uint8Array → data URL
  const mime = mimeType ?? 'image/jpeg';
  const b64 = Buffer.from(image).toString('base64');
  return `data:${mime};base64,${b64}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
