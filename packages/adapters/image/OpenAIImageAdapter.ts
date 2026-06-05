/**
 * OpenAI image generation adapter — DALL-E 3 / DALL-E 2.
 *
 * Install: yarn add openai
 * Env var: OPENAI_API_KEY
 *
 * Notes:
 *   - DALL-E 3 supports only n=1. For multiple images, call generate() multiple times.
 *   - Default model: 'dall-e-3'
 *   - Default size: '1024x1024'
 */
import OpenAI from 'openai';
import type { ImageGenerationPort, ImageGenerationOptions, GeneratedImage } from '@vue-firebase-express/shared';

export interface OpenAIImageAdapterOptions {
  apiKey: string;
  /** Default: 'dall-e-3' */
  defaultModel?: string;
  /** Default: '1024x1024' */
  defaultSize?: string;
}

export class OpenAIImageAdapter implements ImageGenerationPort {
  private readonly client: OpenAI;
  private readonly defaultModel: string;
  private readonly defaultSize: string;

  constructor(options: OpenAIImageAdapterOptions) {
    this.client = new OpenAI({ apiKey: options.apiKey });
    this.defaultModel = options.defaultModel ?? 'dall-e-3';
    this.defaultSize = options.defaultSize ?? '1024x1024';
  }

  async generate(prompt: string, options?: ImageGenerationOptions): Promise<GeneratedImage[]> {
    const model = options?.model ?? this.defaultModel;
    const response = await this.client.images.generate({
      model,
      prompt,
      n: options?.n ?? 1,
      size: (options?.size ?? this.defaultSize) as OpenAI.ImageGenerateParams['size'],
      response_format: (options?.responseFormat ?? 'url') as OpenAI.ImageGenerateParams['response_format'],
    });

    return response.data.map((img) => ({
      url: img.url ?? undefined,
      b64: img.b64_json ?? undefined,
      revisedPrompt: img.revised_prompt ?? undefined,
    }));
  }
}
