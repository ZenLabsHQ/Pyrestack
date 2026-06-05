import { createStep, createWorkflow } from '@mastra/core/workflows';
import { z } from 'zod';
import type { KnowledgeSearcher } from '../tools/knowledge.tool';

const sourceSchema = z.object({ id: z.string(), content: z.string(), score: z.number() });
type Source = z.infer<typeof sourceSchema>;

const intentSchema = z.object({
  query: z.string(),
  intent: z.enum(['question', 'task', 'analysis', 'conversation']),
  keywords: z.array(z.string()),
  needsContext: z.boolean(),
});

const contextResultSchema = z.object({
  sources: z.array(sourceSchema),
  found: z.number(),
});

const responseSchema = z.object({
  answer: z.string(),
  sources: z.array(z.string()),
  intent: z.enum(['question', 'task', 'analysis', 'conversation']),
});

/**
 * Step 1 — Classify query intent. Passes `query` through for downstream steps.
 */
const classifyStep = createStep({
  id: 'classify-query',
  description: 'Classifies query intent and determines if a knowledge base lookup is needed.',
  inputSchema: z.object({
    query: z.string(),
    threadId: z.string().optional(),
  }),
  outputSchema: intentSchema,
  execute: async ({ inputData, mastra }) => {
    const agent = mastra.getAgent('classifier');

    const classifySchema = intentSchema.omit({ query: true });
    const result = await agent.generate(
      `Classify this query and respond ONLY with a JSON object:
{
  "intent": "question" | "task" | "analysis" | "conversation",
  "keywords": string[],
  "needsContext": boolean
}
Query: "${inputData.query}"`,
      { structuredOutput: { schema: classifySchema } },
    );

    return { query: inputData.query, ...result.object };
  },
});

/**
 * Step 2 factory — inject an optional KnowledgeSearcher for RAG.
 * Returns empty sources when no searcher is provided or needsContext is false.
 */
function createGatherContextStep(searcher?: KnowledgeSearcher) {
  return createStep({
    id: 'gather-context',
    description: 'Fetches relevant documents from the knowledge base using semantic search.',
    inputSchema: z.object({
      query: z.string(),
      needsContext: z.boolean(),
      keywords: z.array(z.string()),
    }),
    outputSchema: contextResultSchema,
    execute: async ({ inputData }): Promise<z.infer<typeof contextResultSchema>> => {
      if (!inputData.needsContext || !searcher) return { sources: [], found: 0 };

      const searchQuery = [inputData.query, ...inputData.keywords].join(' ');
      const embedding = await searcher.embed(searchQuery);
      const results = await searcher.search(embedding, 5);
      return { sources: results, found: results.length };
    },
  });
}

/**
 * Step 3 — Synthesize the final answer using gathered context.
 */
const synthesizeStep = createStep({
  id: 'synthesize-response',
  description: 'Generates the final answer with optional source attribution.',
  inputSchema: z.object({
    query: z.string(),
    intent: z.enum(['question', 'task', 'analysis', 'conversation']),
    sources: z.array(sourceSchema),
  }),
  outputSchema: responseSchema,
  execute: async ({ inputData, mastra }): Promise<z.infer<typeof responseSchema>> => {
    const agent = mastra.getAgent('assistant');

    const contextBlock =
      inputData.sources.length > 0
        ? `\n\nRelevant context:\n${inputData.sources.map((s: Source) => `[${s.id}]: ${s.content}`).join('\n\n')}`
        : '';

    const bodySchema = z.object({ answer: z.string(), sources: z.array(z.string()) });
    const result = await agent.generate(
      `${inputData.query}${contextBlock}\n\nRespond with JSON: { "answer": string, "sources": string[] }`,
      { structuredOutput: { schema: bodySchema } },
    );

    return { ...result.object, intent: inputData.intent };
  },
});

/**
 * Creates a research workflow with optional RAG support.
 *
 * Requires agents "classifier" and "assistant" registered in the Mastra instance.
 * Pass a KnowledgeSearcher to enable semantic context retrieval before answering.
 *
 * @example
 *   const workflow = createResearchWorkflow();
 *   // or with RAG:
 *   const workflow = createResearchWorkflow(knowledgeSearcher);
 */
export function createResearchWorkflow(searcher?: KnowledgeSearcher) {
  const gatherContextStep = createGatherContextStep(searcher);

  return createWorkflow({
    id: 'research-workflow',
    description: 'Multi-step: classify intent → gather context → synthesize answer.',
    inputSchema: z.object({
      query: z.string().describe('The user query to process.'),
      threadId: z.string().optional().describe('Conversation thread ID for memory continuity.'),
    }),
    outputSchema: responseSchema,
  })
    .then(classifyStep)
    .map({
      query: { step: classifyStep, path: 'query' },
      needsContext: { step: classifyStep, path: 'needsContext' },
      keywords: { step: classifyStep, path: 'keywords' },
    })
    .then(gatherContextStep)
    .map({
      query: { step: classifyStep, path: 'query' },
      intent: { step: classifyStep, path: 'intent' },
      sources: { step: gatherContextStep, path: 'sources' },
    })
    .then(synthesizeStep)
    .commit();
}
