/**
 * Google Gemini adapter — completion, streaming, and embeddings.
 *
 * Install: yarn add @google/generative-ai
 * Env vars: GEMINI_API_KEY
 */
import { GoogleGenerativeAI } from '@google/generative-ai';
import type {
  AiPort,
  AiMessage,
  AiCompletionOptions,
  AiCompletionResult,
  AiStreamChunk,
  EmbeddingPort,
  EmbeddingOptions,
} from '@vue-firebase-express/shared';

export interface GeminiAdapterOptions {
  apiKey: string;
  /** Default: 'gemini-1.5-flash' */
  defaultModel?: string;
  /** Default: 'text-embedding-004' */
  defaultEmbeddingModel?: string;
}

export class GeminiAdapter implements AiPort, EmbeddingPort {
  private readonly genAI: GoogleGenerativeAI;
  private readonly defaultModel: string;
  private readonly defaultEmbeddingModel: string;

  constructor(options: GeminiAdapterOptions) {
    this.genAI = new GoogleGenerativeAI(options.apiKey);
    this.defaultModel = options.defaultModel ?? 'gemini-1.5-flash';
    this.defaultEmbeddingModel = options.defaultEmbeddingModel ?? 'text-embedding-004';
  }

  async complete(messages: AiMessage[], options?: AiCompletionOptions): Promise<AiCompletionResult> {
    const { systemInstruction, history, lastMessage } = splitMessages(messages, options?.systemPrompt);
    const model = this.genAI.getGenerativeModel({
      model: options?.model ?? this.defaultModel,
      ...(systemInstruction ? { systemInstruction } : {}),
    });
    const chat = model.startChat({ history });
    const result = await chat.sendMessage(lastMessage);
    const response = result.response;
    return {
      content: response.text(),
      model: options?.model ?? this.defaultModel,
      usage: {
        inputTokens: response.usageMetadata?.promptTokenCount ?? 0,
        outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
      },
    };
  }

  async *streamComplete(
    messages: AiMessage[],
    options?: AiCompletionOptions,
  ): AsyncIterable<AiStreamChunk> {
    const { systemInstruction, history, lastMessage } = splitMessages(messages, options?.systemPrompt);
    const model = this.genAI.getGenerativeModel({
      model: options?.model ?? this.defaultModel,
      ...(systemInstruction ? { systemInstruction } : {}),
    });
    const chat = model.startChat({ history });
    const result = await chat.sendMessageStream(lastMessage);
    for await (const chunk of result.stream) {
      const text = chunk.text();
      if (text) yield { delta: text, done: false };
    }
    yield { delta: '', done: true };
  }

  async embed(texts: string | string[], options?: EmbeddingOptions): Promise<number[][]> {
    const modelName = options?.model ?? this.defaultEmbeddingModel;
    const model = this.genAI.getGenerativeModel({ model: modelName });
    const inputs = Array.isArray(texts) ? texts : [texts];

    if (inputs.length === 1) {
      const result = await model.embedContent(inputs[0]);
      return [result.embedding.values as number[]];
    }

    // batchEmbedContents = one API call for N texts, more efficient than Promise.all
    const batch = await model.batchEmbedContents({
      requests: inputs.map((text) => ({
        model: `models/${modelName}`,
        content: { role: 'user', parts: [{ text }] },
      })),
    });
    return batch.embeddings.map((e) => e.values as number[]);
  }
}

function splitMessages(
  messages: AiMessage[],
  systemPrompt?: string,
): {
  systemInstruction: string | undefined;
  history: { role: 'user' | 'model'; parts: { text: string }[] }[];
  lastMessage: string;
} {
  const systemParts = [
    ...(systemPrompt ? [systemPrompt] : []),
    ...messages.filter((m) => m.role === 'system').map((m) => m.content),
  ];
  const nonSystem = messages.filter((m) => m.role !== 'system');
  if (nonSystem.length === 0) throw new Error('GeminiAdapter: at least one non-system message required');

  const history = nonSystem.slice(0, -1).map((m) => ({
    role: (m.role === 'assistant' ? 'model' : 'user') as 'user' | 'model',
    parts: [{ text: m.content }],
  }));
  const lastMessage = nonSystem[nonSystem.length - 1].content;

  return {
    systemInstruction: systemParts.length > 0 ? systemParts.join('\n') : undefined,
    history,
    lastMessage,
  };
}
