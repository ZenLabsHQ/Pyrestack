import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import type { VideoGenerationPort } from '@vue-firebase-express/shared';

export function createGenerateVideoTool(generator: VideoGenerationPort) {
  return createTool({
    id: 'generate-video',
    description:
      'Generates a video from a text prompt using an AI video model (e.g. Higgsfield Seadream, Kling). ' +
      'Returns a URL to the generated video. Use when the user explicitly asks to create or animate a video. ' +
      'Warning: generation typically takes 30–120 seconds.',
    inputSchema: z.object({
      prompt: z
        .string()
        .describe('Detailed text description of the video to generate.'),
      model: z
        .string()
        .optional()
        .describe("Model to use. Higgsfield options: 'seadream', 'kling', 'nano', 'banana'. Defaults to provider default."),
      duration: z
        .number()
        .int()
        .min(1)
        .max(60)
        .optional()
        .describe('Duration in seconds. Provider-specific maximum applies.'),
      aspectRatio: z
        .enum(['16:9', '9:16', '1:1'])
        .optional()
        .describe("Aspect ratio of the output video. Default: '16:9'."),
    }),
    outputSchema: z.object({
      url: z.string().describe('URL of the generated video.'),
      duration: z.number().optional(),
      model: z.string(),
    }),
    execute: async (inputData) => {
      return generator.generate(inputData.prompt, {
        model: inputData.model,
        duration: inputData.duration,
        aspectRatio: inputData.aspectRatio,
      });
    },
  });
}
