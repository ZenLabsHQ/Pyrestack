export type AiContentPart =
  | { type: 'text'; text: string }
  | { type: 'image'; image: string | URL | Uint8Array; mimeType?: string };

export interface AiMessage {
  role: 'user' | 'assistant' | 'system';
  content: string | AiContentPart[];
}

export interface AiCompletionOptions {
  model?: string;
  maxTokens?: number;
  temperature?: number;
  /** Prepended as the system instruction. Also accepts role:'system' messages in the array. */
  systemPrompt?: string;
}

export interface AiCompletionResult {
  content: string;
  model: string;
  usage: { inputTokens: number; outputTokens: number };
}

export interface AiStreamChunk {
  delta: string;
  done: boolean;
}

/** Text completion and streaming. Implemented by AnthropicAdapter, OpenAIAdapter, GeminiAdapter. */
export interface AiPort {
  complete(messages: AiMessage[], options?: AiCompletionOptions): Promise<AiCompletionResult>;
  streamComplete(messages: AiMessage[], options?: AiCompletionOptions): AsyncIterable<AiStreamChunk>;
}

export interface EmbeddingOptions {
  model?: string;
}

/**
 * Vector embedding generation. Implemented by OpenAIAdapter and GeminiAdapter.
 * Anthropic does not offer an embedding API — use OpenAI or Gemini for embeddings.
 */
export interface EmbeddingPort {
  embed(texts: string | string[], options?: EmbeddingOptions): Promise<number[][]>;
}
