export interface VideoGenerationOptions {
  /**
   * Model to use. Provider-specific.
   * Higgsfield examples: 'seadream', 'kling', 'nano', 'banana'
   */
  model?: string;
  /** Duration in seconds. Provider-specific max. */
  duration?: number;
  /** Aspect ratio of the output video. */
  aspectRatio?: '16:9' | '9:16' | '1:1';
  /** Frames per second. Provider-specific. */
  fps?: number;
  /**
   * Optional reference image for image-to-video generation.
   * Pass a URL string, URL object, or raw Uint8Array bytes.
   */
  referenceImage?: string | URL | Uint8Array;
  /** MIME type of the referenceImage when passed as Uint8Array. Default: 'image/jpeg'. */
  mimeType?: string;
}

export interface GeneratedVideo {
  /** Publicly accessible URL of the generated video. */
  url: string;
  /** Duration of the video in seconds, if reported by the provider. */
  duration?: number;
  /** The model that generated this video. */
  model: string;
}

/**
 * Text-to-video (and image-to-video) generation.
 * Implemented by HiggsFieldAdapter and similar providers.
 *
 * Note: video generation is async and typically takes 30–120 seconds.
 * The generate() method blocks until the job completes.
 * Avoid using this directly in Cloud Functions (9-min limit); prefer a two-step
 * job pattern (start → poll) for serverless deployments.
 */
export interface VideoGenerationPort {
  generate(prompt: string, options?: VideoGenerationOptions): Promise<GeneratedVideo>;
}
