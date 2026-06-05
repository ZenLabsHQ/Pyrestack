/**
 * OpenAI adapter — completion, streaming, embeddings, and vision (multimodal).
 *
 * Install: yarn add openai
 * Env vars: OPENAI_API_KEY
 */
import OpenAI from 'openai';
import type {
  AiPort,
  AiMessage,
  AiContentPart,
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

function imageToDataUrl(image: string | URL | Uint8Array, mimeType?: string): string {
  const mime = mimeType ?? 'image/jpeg';
  if (image instanceof URL) return image.href;
  if (image instanceof Uint8Array) {
    return `data:${mime};base64,${Buffer.from(image).toString('base64')}`;
  }
  if (image.startsWith('http://') || image.startsWith('https://')) return image;
  return `data:${mime};base64,${image}`;
}

function toOpenAIUserContent(
  content: string | AiContentPart[],
): string | OpenAI.ChatCompletionContentPart[] {
  if (typeof content === 'string') return content;
  return content.map((part): OpenAI.ChatCompletionContentPart => {
    if (part.type === 'text') return { type: 'text', text: part.text };
    return { type: 'image_url', image_url: { url: imageToDataUrl(part.image, part.mimeType) } };
  });
}

function extractText(content: string | AiContentPart[]): string {
  if (typeof content === 'string') return content;
  return content
    .filter((p): p is Extract<AiContentPart, { type: 'text' }> => p.type === 'text')
    .map((p) => p.text)
    .join('');
}

function buildMessages(
  messages: AiMessage[],
  systemPrompt?: string,
): OpenAI.ChatCompletionMessageParam[] {
  const out: OpenAI.ChatCompletionMessageParam[] = [];
  if (systemPrompt) out.push({ role: 'system', content: systemPrompt });
  for (const m of messages) {
    if (m.role === 'system') {
      out.push({ role: 'system', content: extractText(m.content) });
    } else if (m.role === 'assistant') {
      // assistant messages only support text
      out.push({ role: 'assistant', content: extractText(m.content) });
    } else {
      out.push({ role: 'user', content: toOpenAIUserContent(m.content) });
    }
  }
  return out;
}
