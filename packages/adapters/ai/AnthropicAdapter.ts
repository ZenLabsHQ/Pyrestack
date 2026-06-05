/**
 * Anthropic adapter — text completion, streaming, and vision (multimodal).
 * Anthropic does not offer an embedding API. Use OpenAIAdapter or GeminiAdapter for embeddings.
 *
 * Install: yarn add @anthropic-ai/sdk
 * Env var: ANTHROPIC_API_KEY
 */
import Anthropic from '@anthropic-ai/sdk';
import type {
  AiPort,
  AiMessage,
  AiContentPart,
  AiCompletionOptions,
  AiCompletionResult,
  AiStreamChunk,
} from '@vue-firebase-express/shared';

export interface AnthropicAdapterOptions {
  apiKey: string;
  /** Default: 'claude-sonnet-4-6' */
  defaultModel?: string;
  /** Default: 1024 */
  defaultMaxTokens?: number;
}

export class AnthropicAdapter implements AiPort {
  private readonly client: Anthropic;
  private readonly defaultModel: string;
  private readonly defaultMaxTokens: number;

  constructor(options: AnthropicAdapterOptions) {
    this.client = new Anthropic({ apiKey: options.apiKey });
    this.defaultModel = options.defaultModel ?? 'claude-sonnet-4-6';
    this.defaultMaxTokens = options.defaultMaxTokens ?? 1024;
  }

  async complete(messages: AiMessage[], options?: AiCompletionOptions): Promise<AiCompletionResult> {
    const { systemText, userMessages } = splitSystem(messages, options?.systemPrompt);
    const response = await this.client.messages.create({
      model: options?.model ?? this.defaultModel,
      max_tokens: options?.maxTokens ?? this.defaultMaxTokens,
      ...(options?.temperature !== undefined ? { temperature: options.temperature } : {}),
      ...(systemText ? { system: systemText } : {}),
      messages: userMessages.map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: toAnthropicContent(m.content),
      })),
    });
    const block = response.content[0];
    return {
      content: block.type === 'text' ? block.text : '',
      model: response.model,
      usage: { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens },
    };
  }

  async *streamComplete(
    messages: AiMessage[],
    options?: AiCompletionOptions,
  ): AsyncIterable<AiStreamChunk> {
    const { systemText, userMessages } = splitSystem(messages, options?.systemPrompt);
    const stream = this.client.messages.stream({
      model: options?.model ?? this.defaultModel,
      max_tokens: options?.maxTokens ?? this.defaultMaxTokens,
      ...(options?.temperature !== undefined ? { temperature: options.temperature } : {}),
      ...(systemText ? { system: systemText } : {}),
      messages: userMessages.map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: toAnthropicContent(m.content),
      })),
    });
    for await (const event of stream) {
      if (
        event.type === 'content_block_delta' &&
        event.delta.type === 'text_delta'
      ) {
        yield { delta: event.delta.text, done: false };
      }
    }
    yield { delta: '', done: true };
  }
}

type AnthropicContent = string | Anthropic.MessageParam['content'];

function toAnthropicContent(content: string | AiContentPart[]): AnthropicContent {
  if (typeof content === 'string') return content;
  return content.map((part): Anthropic.ContentBlockParam => {
    if (part.type === 'text') return { type: 'text', text: part.text };
    return imagePartToAnthropic(part);
  });
}

function imagePartToAnthropic(part: Extract<AiContentPart, { type: 'image' }>): Anthropic.ContentBlockParam {
  const { image, mimeType } = part;
  const mediaType = (mimeType ?? 'image/jpeg') as Anthropic.Base64ImageSource['media_type'];

  if (image instanceof URL) {
    return { type: 'image', source: { type: 'url', url: image.href } };
  }
  if (image instanceof Uint8Array) {
    const data = Buffer.from(image).toString('base64');
    return { type: 'image', source: { type: 'base64', media_type: mediaType, data } };
  }
  // string: detect URL vs base64
  if (image.startsWith('http://') || image.startsWith('https://')) {
    return { type: 'image', source: { type: 'url', url: image } };
  }
  return { type: 'image', source: { type: 'base64', media_type: mediaType, data: image } };
}

function extractText(content: string | AiContentPart[]): string {
  if (typeof content === 'string') return content;
  return content
    .filter((p): p is Extract<AiContentPart, { type: 'text' }> => p.type === 'text')
    .map((p) => p.text)
    .join('');
}

function splitSystem(
  messages: AiMessage[],
  systemPrompt?: string,
): { systemText: string | undefined; userMessages: AiMessage[] } {
  const systemParts = [
    ...(systemPrompt ? [systemPrompt] : []),
    ...messages.filter((m) => m.role === 'system').map((m) => extractText(m.content)),
  ];
  return {
    systemText: systemParts.length > 0 ? systemParts.join('\n') : undefined,
    userMessages: messages.filter((m) => m.role !== 'system'),
  };
}
