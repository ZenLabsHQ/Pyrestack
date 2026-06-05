/**
 * Google Gemini adapter — completion, streaming, embeddings, and vision (multimodal).
 *
 * Install: yarn add @google/generative-ai
 * Env vars: GEMINI_API_KEY
 *
 * Vision notes:
 *   - base64 strings and Uint8Array images are sent as inlineData (works immediately).
 *   - URL strings are sent as fileData (requires the Gemini File API; use the Files SDK for large files).
 */
import { GoogleGenerativeAI } from '@google/generative-ai';
import type { Content, Part } from '@google/generative-ai';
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
    const { systemInstruction, history, lastParts } = splitMessages(messages, options?.systemPrompt);
    const model = this.genAI.getGenerativeModel({
      model: options?.model ?? this.defaultModel,
      ...(systemInstruction ? { systemInstruction } : {}),
    });
    const chat = model.startChat({ history });
    const result = await chat.sendMessage(lastParts);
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
    const { systemInstruction, history, lastParts } = splitMessages(messages, options?.systemPrompt);
    const model = this.genAI.getGenerativeModel({
      model: options?.model ?? this.defaultModel,
      ...(systemInstruction ? { systemInstruction } : {}),
    });
    const chat = model.startChat({ history });
    const result = await chat.sendMessageStream(lastParts);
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

    const batch = await model.batchEmbedContents({
      requests: inputs.map((text) => ({
        model: `models/${modelName}`,
        content: { role: 'user', parts: [{ text }] },
      })),
    });
    return batch.embeddings.map((e) => e.values as number[]);
  }
}

function toParts(content: string | AiContentPart[]): Part[] {
  if (typeof content === 'string') return [{ text: content }];
  return content.map((part): Part => {
    if (part.type === 'text') return { text: part.text };
    return imagePartToGemini(part);
  });
}

function imagePartToGemini(part: Extract<AiContentPart, { type: 'image' }>): Part {
  const { image, mimeType = 'image/jpeg' } = part;

  if (image instanceof Uint8Array) {
    return { inlineData: { mimeType, data: Buffer.from(image).toString('base64') } };
  }
  if (image instanceof URL) {
    return { fileData: { mimeType, fileUri: image.href } };
  }
  if (image.startsWith('http://') || image.startsWith('https://')) {
    return { fileData: { mimeType, fileUri: image } };
  }
  // base64 string
  return { inlineData: { mimeType, data: image } };
}

function extractText(content: string | AiContentPart[]): string {
  if (typeof content === 'string') return content;
  return content
    .filter((p): p is Extract<AiContentPart, { type: 'text' }> => p.type === 'text')
    .map((p) => p.text)
    .join('');
}

function splitMessages(
  messages: AiMessage[],
  systemPrompt?: string,
): {
  systemInstruction: string | undefined;
  history: Content[];
  lastParts: Part[];
} {
  const systemParts = [
    ...(systemPrompt ? [systemPrompt] : []),
    ...messages.filter((m) => m.role === 'system').map((m) => extractText(m.content)),
  ];
  const nonSystem = messages.filter((m) => m.role !== 'system');
  if (nonSystem.length === 0) throw new Error('GeminiAdapter: at least one non-system message required');

  const history: Content[] = nonSystem.slice(0, -1).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: toParts(m.content),
  }));
  const lastParts = toParts(nonSystem[nonSystem.length - 1].content);

  return {
    systemInstruction: systemParts.length > 0 ? systemParts.join('\n') : undefined,
    history,
    lastParts,
  };
}
