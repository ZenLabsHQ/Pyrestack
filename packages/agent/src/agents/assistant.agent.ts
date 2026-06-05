import { Agent } from '@mastra/core/agent';
import type { ToolsInput } from '@mastra/core/agent';
import type { MastraModelConfig } from '@mastra/core/llm';
import type { Memory } from '@mastra/memory';
import { getCurrentDateTimeTool } from '../tools/datetime.tool';
import { createKnowledgeSearchTool, type KnowledgeSearcher } from '../tools/knowledge.tool';

export interface AssistantAgentOptions {
  model: MastraModelConfig;
  memory?: Memory;
  /** Inject your EmbeddingPort + VectorDatabase to enable RAG. */
  knowledgeSearcher?: KnowledgeSearcher;
  /** Appended to default system instructions. */
  extraInstructions?: string;
}

export function createAssistantAgent(options: AssistantAgentOptions): Agent {
  const tools: ToolsInput = {
    getCurrentDateTimeTool,
    ...(options.knowledgeSearcher
      ? { searchKnowledgeBase: createKnowledgeSearchTool(options.knowledgeSearcher) }
      : {}),
  };

  const instructions = [
    'You are a helpful, concise assistant.',
    'Always use the getCurrentDateTimeTool when the user asks about time or date.',
    options.knowledgeSearcher
      ? 'Before answering factual questions, search the knowledge base for relevant context.'
      : null,
    options.extraInstructions ?? null,
  ]
    .filter(Boolean)
    .join('\n');

  return new Agent({
    id: 'assistant',
    name: 'Assistant',
    instructions,
    model: options.model,
    tools,
    ...(options.memory ? { memory: options.memory } : {}),
  });
}
