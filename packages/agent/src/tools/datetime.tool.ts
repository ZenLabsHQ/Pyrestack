import { createTool } from '@mastra/core/tools';
import { z } from 'zod';

export const getCurrentDateTimeTool = createTool({
  id: 'get-current-datetime',
  description: 'Returns the current date and time. Use this whenever the user asks about the current time, date, or anything time-sensitive.',
  inputSchema: z.object({
    timezone: z.string().optional().describe('IANA timezone (e.g. "Asia/Jakarta"). Defaults to UTC.'),
  }),
  outputSchema: z.object({
    iso: z.string(),
    readable: z.string(),
    timezone: z.string(),
  }),
  execute: async (inputData) => {
    const tz = inputData.timezone ?? 'UTC';
    const now = new Date();
    return {
      iso: now.toISOString(),
      readable: now.toLocaleString('en-US', { timeZone: tz, dateStyle: 'full', timeStyle: 'long' }),
      timezone: tz,
    };
  },
});
