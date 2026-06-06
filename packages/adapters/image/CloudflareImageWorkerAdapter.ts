/**
 * Cloudflare Image Worker adapter — self-hosted image generation via Cloudflare Workers AI.
 *
 * Based on: https://github.com/dotusmanali/Cloudflare-Image-Worker
 * Credit: @dotusmanali
 *
 * No extra packages — uses native fetch.
 * Deploy the worker yourself, then point this adapter at your worker's URL.
 *
 * Env vars (recommended):
 *   CLOUDFLARE_IMAGE_WORKER_URL   — your worker URL, e.g. https://cf-image.your-subdomain.workers.dev
 *   CLOUDFLARE_IMAGE_WORKER_KEY   — the API_KEY secret you set on the worker (optional if open)
 *
 * Available models (Cloudflare Workers AI):
 *   @cf/black-forest-labs/flux-1-schnell       — default, best overall
 *   @cf/black-forest-labs/flux-2-klein-9b      — newer
 *   @cf/bytedance/stable-diffusion-xl-lightning — fast
 *   @cf/stabilityai/stable-diffusion-xl-base-1.0 — quality
 *   @cf/lykon/dreamshaper-8-lcm               — art style
 *
 * Note: the worker always returns base64-encoded PNG (b64_json).
 * GeneratedImage.b64 is always populated; .url is never set.
 */
import type { ImageGenerationPort, ImageGenerationOptions, GeneratedImage } from '@vue-firebase-express/shared';

export interface CloudflareImageWorkerAdapterOptions {
  /**
   * Base URL of your deployed Cloudflare Image Worker.
   * Example: 'https://cf-image.your-subdomain.workers.dev'
   */
  workerUrl: string;
  /**
   * Bearer token matching the API_KEY secret set on your worker.
   * Omit if your worker has no API_KEY configured (open access).
   */
  apiKey?: string;
  /**
   * Default model. Must be a full Cloudflare Workers AI model ID.
   * Default: '@cf/black-forest-labs/flux-1-schnell'
   */
  defaultModel?: string;
  /** Default number of inference steps (1–20). Default: 4 */
  defaultNumInferenceSteps?: number;
  /** Default guidance scale. Default: 7.5 */
  defaultGuidanceScale?: number;
}

export interface CloudflareImageGenerationOptions extends ImageGenerationOptions {
  /**
   * Number of diffusion steps (1–20). Higher = better quality, slower.
   * Default: 4
   */
  numInferenceSteps?: number;
  /**
   * Guidance scale — how closely to follow the prompt.
   * Default: 7.5
   */
  guidanceScale?: number;
  /**
   * Negative prompt — describe what to avoid in the image.
   * Example: 'blurry, low quality, watermark'
   */
  negativePrompt?: string;
}

interface WorkerResponse {
  created: number;
  data: Array<{ b64_json: string; revised_prompt?: string }>;
  model: string;
  warning?: string | null;
}

export class CloudflareImageWorkerAdapter implements ImageGenerationPort {
  private readonly workerUrl: string;
  private readonly apiKey: string | undefined;
  private readonly defaultModel: string;
  private readonly defaultNumInferenceSteps: number;
  private readonly defaultGuidanceScale: number;

  constructor(options: CloudflareImageWorkerAdapterOptions) {
    this.workerUrl = options.workerUrl.replace(/\/$/, '');
    this.apiKey = options.apiKey;
    this.defaultModel = options.defaultModel ?? '@cf/black-forest-labs/flux-1-schnell';
    this.defaultNumInferenceSteps = options.defaultNumInferenceSteps ?? 4;
    this.defaultGuidanceScale = options.defaultGuidanceScale ?? 7.5;
  }

  async generate(
    prompt: string,
    options?: CloudflareImageGenerationOptions,
  ): Promise<GeneratedImage[]> {
    const body: Record<string, unknown> = {
      prompt,
      model: options?.model ?? this.defaultModel,
      n: options?.n ?? 1,
      num_inference_steps: options?.numInferenceSteps ?? this.defaultNumInferenceSteps,
      guidance_scale: options?.guidanceScale ?? this.defaultGuidanceScale,
    };
    if (options?.negativePrompt) body.negative_prompt = options.negativePrompt;

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;

    const res = await fetch(`${this.workerUrl}/v1/images/generations`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`[CloudflareImageWorker] Request failed (${res.status}): ${text}`);
    }

    const data = (await res.json()) as WorkerResponse;

    return data.data.map((img) => ({
      b64: img.b64_json,
      revisedPrompt: img.revised_prompt,
    }));
  }

  /** Fetch all available models from the worker. */
  async listModels(): Promise<string[]> {
    const headers: Record<string, string> = {};
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;

    const res = await fetch(`${this.workerUrl}/v1/models`, { headers });
    if (!res.ok) throw new Error(`[CloudflareImageWorker] listModels failed (${res.status})`);

    const data = (await res.json()) as { data: Array<{ id: string }> };
    return data.data.map((m) => m.id);
  }
}
