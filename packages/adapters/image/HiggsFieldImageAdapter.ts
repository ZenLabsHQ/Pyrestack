/**
 * Higgsfield AI image generation adapter.
 * Uses native fetch — no extra packages needed.
 * Env var: HIGGSFIELD_API_KEY
 *
 * Higgsfield image generation is async: the API returns a job ID which is polled
 * until the image is ready. generate() blocks until completion.
 *
 * For serverless (Cloud Functions), use the two-step API:
 *   const jobId = await adapter.startJob(prompt, options);  // submit and return fast
 *   const images = await adapter.pollJob(jobId);            // call from a second endpoint
 */
import type { ImageGenerationPort, ImageGenerationOptions, GeneratedImage } from '@vue-firebase-express/shared';

export interface HiggsFieldImageAdapterOptions {
  apiKey: string;
  /**
   * Default model when none is specified in generate() options.
   * Default: 'imagen'
   */
  defaultModel?: string;
  /**
   * Base URL of the Higgsfield API.
   * Default: 'https://api.higgsfield.ai/v1'
   */
  baseUrl?: string;
  /**
   * How often to poll for job completion, in milliseconds.
   * Default: 2000
   */
  pollIntervalMs?: number;
  /**
   * Maximum time to wait for a job to complete, in milliseconds.
   * Throws if exceeded. Default: 120_000 (2 minutes)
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
  images?: Array<{ url?: string; b64?: string }>;
  error?: string;
}

export class HiggsFieldImageAdapter implements ImageGenerationPort {
  private readonly apiKey: string;
  private readonly defaultModel: string;
  private readonly baseUrl: string;
  private readonly pollIntervalMs: number;
  private readonly timeoutMs: number;

  constructor(options: HiggsFieldImageAdapterOptions) {
    this.apiKey = options.apiKey;
    this.defaultModel = options.defaultModel ?? 'imagen';
    this.baseUrl = (options.baseUrl ?? 'https://api.higgsfield.ai/v1').replace(/\/$/, '');
    this.pollIntervalMs = options.pollIntervalMs ?? 2000;
    this.timeoutMs = options.timeoutMs ?? 120_000;
  }

  async generate(prompt: string, options?: ImageGenerationOptions): Promise<GeneratedImage[]> {
    const model = options?.model ?? this.defaultModel;
    const job = await this.submitJob(prompt, model, options);
    return this.waitForCompletion(job.id);
  }

  /**
   * Submit an image generation job and return the job ID immediately.
   * Use with pollJob() for a two-step serverless pattern.
   */
  async startJob(prompt: string, options?: ImageGenerationOptions): Promise<string> {
    const model = options?.model ?? this.defaultModel;
    const job = await this.submitJob(prompt, model, options);
    return job.id;
  }

  /**
   * Poll a job by ID until it completes or fails.
   * Use in combination with startJob() for a two-step serverless pattern.
   */
  async pollJob(jobId: string): Promise<GeneratedImage[]> {
    return this.waitForCompletion(jobId);
  }

  private async submitJob(
    prompt: string,
    model: string,
    options?: ImageGenerationOptions,
  ): Promise<SubmitResponse> {
    const body: Record<string, unknown> = { prompt, model };
    if (options?.n !== undefined) body.n = options.n;
    if (options?.size !== undefined) body.size = options.size;
    if (options?.responseFormat !== undefined) body.response_format = options.responseFormat;

    const res = await fetch(`${this.baseUrl}/image/generate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`[HiggsField] Image submit failed (${res.status}): ${text}`);
    }

    return res.json() as Promise<SubmitResponse>;
  }

  private async waitForCompletion(jobId: string): Promise<GeneratedImage[]> {
    const deadline = Date.now() + this.timeoutMs;

    while (Date.now() < deadline) {
      const status = await this.getJobStatus(jobId);

      if (status.status === 'completed') {
        if (!status.images?.length) {
          throw new Error(`[HiggsField] Image job ${jobId} completed but returned no images`);
        }
        return status.images.map((img) => ({
          url: img.url ?? undefined,
          b64: img.b64 ?? undefined,
        }));
      }

      if (status.status === 'failed') {
        throw new Error(`[HiggsField] Image job ${jobId} failed: ${status.error ?? 'unknown error'}`);
      }

      await sleep(this.pollIntervalMs);
    }

    throw new Error(`[HiggsField] Image job ${jobId} timed out after ${this.timeoutMs}ms`);
  }

  private async getJobStatus(jobId: string): Promise<StatusResponse> {
    const res = await fetch(`${this.baseUrl}/image/${jobId}`, {
      headers: { Authorization: `Bearer ${this.apiKey}` },
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`[HiggsField] Image status check failed (${res.status}): ${text}`);
    }

    return res.json() as Promise<StatusResponse>;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
