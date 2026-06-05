import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import type { ImageGenerationPort } from '@vue-firebase-express/shared';

export function createGenerateImageTool(generator: ImageGenerationPort) {
  return createTool({
    id: 'generate-image',
    description:
      'Generates one or more images from a text prompt using an AI image model (e.g. DALL-E 3). ' +
      'Returns image URLs or base64 data. Use when the user explicitly asks for image creation or generation.',
    inputSchema: z.object({
      prompt: z.string().describe('The text description of the image to generate.'),
      size: z
        .enum(['1024x1024', '1792x1024', '1024x1792'])
        .optional()
        .describe("Image dimensions. Default: '1024x1024'."),
      n: z
        .number()
        .int()
        .min(1)
        .max(4)
        .optional()
        .describe('Number of images to generate (DALL-E 3 supports max 1). Default: 1.'),
      responseFormat: z
        .enum(['url', 'b64_json'])
        .optional()
        .describe("Return type: 'url' for a hosted link (expires ~1h), 'b64_json' for raw base64 PNG. Default: 'url'."),
    }),
    outputSchema: z.object({
      images: z.array(
        z.object({
          url: z.string().optional(),
          b64: z.string().optional(),
          revisedPrompt: z.string().optional(),
        }),
      ),
    }),
    execute: async (inputData) => {
      const images = await generator.generate(inputData.prompt, {
        size: inputData.size,
        n: inputData.n,
        responseFormat: inputData.responseFormat,
      });
      return { images };
    },
  });
}
