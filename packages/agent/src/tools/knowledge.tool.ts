import { createTool } from '@mastra/core/tools';
import { z } from 'zod';

export interface KnowledgeSearcher {
  search(query: number[], limit?: number): Promise<{ id: string; content: string; score: number }[]>;
  embed(text: string): Promise<number[]>;
}

/**
 * Factory — inject your EmbeddingPort + VectorDatabase implementation.
 *
 * Example:
 *   const searcher = {
 *     embed: (text) => embeddingAdapter.embed(text).then(r => r[0]),
 *     search: (vec, limit) => knowledgeDb.findSimilar(vec, { limit }).then(r => r.map(x => ({ id: x.item.id, content: x.item.content, score: x.distance }))),
 *   };
 *   tools: { searchKnowledge: createKnowledgeSearchTool(searcher) }
 */
export function createKnowledgeSearchTool(searcher: KnowledgeSearcher) {
  return createTool({
    id: 'search-knowledge-base',
    description:
      'Searches the project knowledge base using semantic similarity. Use this to find relevant documents, FAQs, policies, or any stored information before answering factual questions.',
    inputSchema: z.object({
      query: z.string().describe('The natural language search query.'),
      limit: z.number().int().min(1).max(10).optional().describe('Maximum results to return. Defaults to 5.'),
    }),
    outputSchema: z.object({
      results: z.array(
        z.object({
          id: z.string(),
          content: z.string(),
          score: z.number(),
        }),
      ),
      found: z.number(),
    }),
    execute: async (inputData) => {
      const embedding = await searcher.embed(inputData.query);
      const results = await searcher.search(embedding, inputData.limit ?? 5);
      return { results, found: results.length };
    },
  });
}
