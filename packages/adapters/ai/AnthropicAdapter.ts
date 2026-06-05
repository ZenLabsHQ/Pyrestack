/**
 * Anthropic adapter — text completion and streaming only.
 * Anthropic does not offer an embedding API. Use OpenAIAdapter or GeminiAdapter for embeddings.
 *
 * Install: yarn add @anthropic-ai/sdk
 * Env var: ANTHROPIC_API_KEY
 */
import Anthropic from '@anthropic-ai/sdk';
import type {
  AiPort,
  AiMessage,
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
        content: m.content,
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
        content: m.content,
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

function splitSystem(
  messages: AiMessage[],
  systemPrompt?: string,
): { systemText: string | undefined; userMessages: AiMessage[] } {
  const systemParts = [
    ...(systemPrompt ? [systemPrompt] : []),
    ...messages.filter((m) => m.role === 'system').map((m) => m.content),
  ];
  return {
    systemText: systemParts.length > 0 ? systemParts.join('\n') : undefined,
    userMessages: messages.filter((m) => m.role !== 'system'),
  };
}
