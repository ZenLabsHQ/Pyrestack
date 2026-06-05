export interface ImageGenerationOptions {
  /** Image size. Provider-specific; e.g. '1024x1024', '1792x1024'. Default: '1024x1024' */
  size?: string;
  /** Number of images to generate. Default: 1 */
  n?: number;
  /**
   * Response format. 'url' = temporary hosted link, 'b64_json' = base64-encoded PNG.
   * Default: 'url'. Note: DALL-E 3 only generates 1 image per call.
   */
  responseFormat?: 'url' | 'b64_json';
  /** Model override (e.g. 'dall-e-3', 'dall-e-2'). */
  model?: string;
}

export interface GeneratedImage {
  /** Temporary URL of the generated image (when responseFormat is 'url'). Expires after ~1h. */
  url?: string;
  /** Base64-encoded PNG data (when responseFormat is 'b64_json'). */
  b64?: string;
  /** Revised/expanded prompt returned by DALL-E 3. */
  revisedPrompt?: string;
}

/** Text-to-image generation. Implemented by OpenAIImageAdapter. */
export interface ImageGenerationPort {
  generate(prompt: string, options?: ImageGenerationOptions): Promise<GeneratedImage[]>;
}
