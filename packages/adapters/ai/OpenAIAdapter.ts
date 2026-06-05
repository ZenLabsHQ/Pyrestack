/**
 * OpenAI adapter — completion, streaming, and embeddings.
 *
 * Install: yarn add openai
 * Env vars: OPENAI_API_KEY
 */
import OpenAI from 'openai';
import type {
  AiPort,
  AiMessage,
  AiCompletionOptions,
  AiCompletionResult,
  AiStreamChunk,
  EmbeddingPort,
  EmbeddingOptions,
} from '@vue-firebase-express/shared';

export interface OpenAIAdapterOptions {
  apiKey: string;
  /** Default: 'gpt-4o' */
  defaultModel?: string;
  /** Default: 'text-embedding-3-small' */
  defaultEmbeddingModel?: string;
  /** Default: 1024 */
  defaultMaxTokens?: number;
}

export class OpenAIAdapter implements AiPort, EmbeddingPort {
  private readonly client: OpenAI;
  private readonly defaultModel: string;
  private readonly defaultEmbeddingModel: string;
  private readonly defaultMaxTokens: number;

  constructor(options: OpenAIAdapterOptions) {
    this.client = new OpenAI({ apiKey: options.apiKey });
    this.defaultModel = options.defaultModel ?? 'gpt-4o';
    this.defaultEmbeddingModel = options.defaultEmbeddingModel ?? 'text-embedding-3-small';
    this.defaultMaxTokens = options.defaultMaxTokens ?? 1024;
  }

  async complete(messages: AiMessage[], options?: AiCompletionOptions): Promise<AiCompletionResult> {
    const response = await this.client.chat.completions.create({
      model: options?.model ?? this.defaultModel,
      max_tokens: options?.maxTokens ?? this.defaultMaxTokens,
      ...(options?.temperature !== undefined ? { temperature: options.temperature } : {}),
      messages: buildMessages(messages, options?.systemPrompt),
    });
    const choice = response.choices[0];
    return {
      content: choice.message.content ?? '',
      model: response.model,
      usage: {
        inputTokens: response.usage?.prompt_tokens ?? 0,
        outputTokens: response.usage?.completion_tokens ?? 0,
      },
    };
  }

  async *streamComplete(
    messages: AiMessage[],
    options?: AiCompletionOptions,
  ): AsyncIterable<AiStreamChunk> {
    const stream = await this.client.chat.completions.create({
      model: options?.model ?? this.defaultModel,
      max_tokens: options?.maxTokens ?? this.defaultMaxTokens,
      ...(options?.temperature !== undefined ? { temperature: options.temperature } : {}),
      messages: buildMessages(messages, options?.systemPrompt),
      stream: true,
    });
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content;
      if (delta) yield { delta, done: false };
      if (chunk.choices[0]?.finish_reason) {
        yield { delta: '', done: true };
        return;
      }
    }
    yield { delta: '', done: true };
  }

  async embed(texts: string | string[], options?: EmbeddingOptions): Promise<number[][]> {
    const input = Array.isArray(texts) ? texts : [texts];
    const response = await this.client.embeddings.create({
      model: options?.model ?? this.defaultEmbeddingModel,
      input,
    });
    return response.data
      .sort((a, b) => a.index - b.index)
      .map((d) => d.embedding);
  }
}

function buildMessages(
  messages: AiMessage[],
  systemPrompt?: string,
): OpenAI.ChatCompletionMessageParam[] {
  const out: OpenAI.ChatCompletionMessageParam[] = [];
  if (systemPrompt) out.push({ role: 'system', content: systemPrompt });
  for (const m of messages) {
    out.push({ role: m.role as 'user' | 'assistant' | 'system', content: m.content });
  }
  return out;
}
