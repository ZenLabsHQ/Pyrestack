import { Mastra } from '@mastra/core/mastra';
import { Agent } from '@mastra/core/agent';
import type { MastraModelConfig } from '@mastra/core/llm';
import { Memory } from '@mastra/memory';
import { UpstashStore } from '@mastra/upstash';
import type { ImageGenerationPort, VideoGenerationPort } from '@vue-firebase-express/shared';
import { createAssistantAgent, type AssistantAgentOptions } from './agents/assistant.agent';
import { createResearchWorkflow } from './workflows/research.workflow';

export type AiProvider = 'anthropic' | 'openai' | 'gemini';

export interface MastraConfig {
  /** Primary language model for the assistant agent. */
  model: MastraModelConfig;
  /** Lightweight model used for classification steps. Defaults to `model` when omitted. */
  classifierModel?: MastraModelConfig;
  /** Inject a KnowledgeSearcher to enable RAG in the assistant and research workflow. */
  knowledgeSearcher?: AssistantAgentOptions['knowledgeSearcher'];
  /** Upstash credentials for persistent conversation memory. Falls back to in-memory. */
  upstash?: { url: string; token: string };
  /** Override the assistant's system instructions. */
  assistantInstructions?: string;
  /** Inject an ImageGenerationPort to enable the generate-image tool in the assistant. */
  imageGenerator?: ImageGenerationPort;
  /** Inject a VideoGenerationPort to enable the generate-video tool in the assistant. */
  videoGenerator?: VideoGenerationPort;
}

/**
 * Options for createMastraFromEnv.
 * Prefer these over setting every env var when configuring programmatically.
 */
export interface MastraEnvConfig {
  /**
   * Which AI provider to use for the assistant.
   * Overrides AI_PROVIDER env var.
   */
  provider?: AiProvider;
  /**
   * Model override for the assistant (e.g. 'claude-opus-4-7').
   * Overrides AI_MODEL env var.
   */
  model?: string;
  /**
   * Separate provider for the classifier agent.
   * Useful for using a cheaper/faster model for classification.
   * Overrides AI_CLASSIFIER_PROVIDER env var.
   */
  classifierProvider?: AiProvider;
  /**
   * Model override for the classifier agent.
   * Overrides AI_CLASSIFIER_MODEL env var.
   */
  classifierModel?: string;
  /** Additional overrides merged into the final MastraConfig. */
  overrides?: Omit<MastraConfig, 'model' | 'classifierModel'>;
}

function buildMemory(upstash?: { url: string; token: string }): Memory {
  if (upstash) {
    return new Memory({
      storage: new UpstashStore({ id: 'agent-memory', url: upstash.url, token: upstash.token }),
    });
  }
  return new Memory();
}

export function createMastraInstance(config: MastraConfig): Mastra {
  const memory = buildMemory(config.upstash);
  const researchWorkflow = createResearchWorkflow(config.knowledgeSearcher);

  const assistant = createAssistantAgent({
    model: config.model,
    memory,
    knowledgeSearcher: config.knowledgeSearcher,
    extraInstructions: config.assistantInstructions,
    imageGenerator: config.imageGenerator,
    videoGenerator: config.videoGenerator,
  });

  const classifier = new Agent({
    id: 'classifier',
    name: 'Classifier',
    instructions:
      'You are a query classification engine. Always respond with valid JSON only — no prose, no markdown.',
    model: config.classifierModel ?? config.model,
  });

  return new Mastra({
    agents: { assistant, classifier },
    workflows: { researchWorkflow },
  });
}

/**
 * Create a Mastra instance configured from environment variables.
 *
 * Required env vars:
 *   AI_PROVIDER=anthropic|openai|gemini   — which provider to use
 *
 * Provider API keys (only the selected provider's key is required):
 *   ANTHROPIC_API_KEY=...
 *   OPENAI_API_KEY=...
 *   GEMINI_API_KEY=...
 *
 * Optional model overrides:
 *   AI_MODEL=claude-sonnet-4-6            — override default model
 *   AI_CLASSIFIER_PROVIDER=openai         — use a different provider for classification
 *   AI_CLASSIFIER_MODEL=gpt-4o-mini       — cheaper model for classification steps
 *
 * Optional memory (persistent across restarts):
 *   UPSTASH_REDIS_REST_URL=...
 *   UPSTASH_REDIS_REST_TOKEN=...
 */
export async function createMastraFromEnv(envConfig: MastraEnvConfig = {}): Promise<Mastra> {
  const provider = (envConfig.provider ?? process.env.AI_PROVIDER) as AiProvider | undefined;
  if (!provider) {
    throw new Error(
      '[mastra] AI_PROVIDER is required. Set it to one of: anthropic, openai, gemini.\n' +
        'Example: AI_PROVIDER=anthropic',
    );
  }

  const model = await resolveModel(provider, envConfig.model ?? process.env.AI_MODEL);

  const classifierProviderName = (envConfig.classifierProvider ??
    process.env.AI_CLASSIFIER_PROVIDER) as AiProvider | undefined;

  const classifierModel =
    classifierProviderName && classifierProviderName !== provider
      ? await resolveModel(
          classifierProviderName,
          envConfig.classifierModel ?? process.env.AI_CLASSIFIER_MODEL,
        )
      : envConfig.classifierModel
        ? await resolveModel(provider, envConfig.classifierModel)
        : undefined;

  const upstash =
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
      ? { url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN }
      : undefined;

  return createMastraInstance({
    model,
    classifierModel,
    upstash,
    ...envConfig.overrides,
  });
}

async function resolveModel(provider: AiProvider, modelOverride?: string): Promise<MastraModelConfig> {
  switch (provider) {
    case 'anthropic': {
      const apiKey = process.env.ANTHROPIC_API_KEY;
      if (!apiKey) throw new Error('[mastra] ANTHROPIC_API_KEY is not set.');
      const { createAnthropic } = await import('@ai-sdk/anthropic');
      return createAnthropic({ apiKey })(modelOverride ?? 'claude-sonnet-4-6');
    }
    case 'openai': {
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) throw new Error('[mastra] OPENAI_API_KEY is not set.');
      const { createOpenAI } = await import('@ai-sdk/openai');
      return createOpenAI({ apiKey })(modelOverride ?? 'gpt-4o');
    }
    case 'gemini': {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) throw new Error('[mastra] GEMINI_API_KEY is not set.');
      const { createGoogleGenerativeAI } = await import('@ai-sdk/google');
      return createGoogleGenerativeAI({ apiKey })(modelOverride ?? 'gemini-1.5-flash');
    }
    default:
      throw new Error(
        `[mastra] Unknown AI provider: "${provider as string}". Valid options: anthropic, openai, gemini.`,
      );
  }
}
