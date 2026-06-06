# @vue-firebase-express/agent

Mastra-powered AI agent workspace. Provides a pluggable assistant agent, a multi-step research workflow, and optional RAG (Retrieval-Augmented Generation) via your existing `VectorDatabase`.

---

## Architecture

```
src/
  mastra.ts              ← Mastra instance factory (createMastraInstance / createMastraFromEnv)
  agents/
    assistant.agent.ts   ← General-purpose assistant with optional RAG and memory
  tools/
    datetime.tool.ts     ← getCurrentDateTimeTool (always available)
    knowledge.tool.ts    ← createKnowledgeSearchTool(searcher) — optional RAG tool
  workflows/
    research.workflow.ts ← createResearchWorkflow(searcher?) — 3-step AI pipeline
```

---

## Installation

Packages are installed via yarn workspace — no version pinning needed in your code.

```bash
yarn workspace @vue-firebase-express/agent add @mastra/core @mastra/memory @mastra/upstash ai zod

# Add at least one AI provider:
yarn workspace @vue-firebase-express/agent add -D @ai-sdk/anthropic
yarn workspace @vue-firebase-express/agent add -D @ai-sdk/openai
yarn workspace @vue-firebase-express/agent add -D @ai-sdk/google
```

---

## Environment Variables

### Required

| Variable | Description |
|---|---|
| `AI_PROVIDER` | Which provider to use: `anthropic`, `openai`, or `gemini` |

### Provider API Keys (only the selected provider's key is needed)

| Variable | Provider |
|---|---|
| `ANTHROPIC_API_KEY` | Anthropic (Claude) |
| `OPENAI_API_KEY` | OpenAI (GPT-4o) |
| `GEMINI_API_KEY` | Google (Gemini) |

### Optional — Model Overrides

| Variable | Default | Description |
|---|---|---|
| `AI_MODEL` | Provider default | Override the assistant model (e.g. `claude-opus-4-7`) |
| `AI_CLASSIFIER_PROVIDER` | Same as `AI_PROVIDER` | Use a cheaper provider for classification steps |
| `AI_CLASSIFIER_MODEL` | Provider default | Override the classifier model (e.g. `gpt-4o-mini`) |

### Optional — Persistent Memory

Without these, conversation memory is in-process only (lost on restart).

| Variable | Description |
|---|---|
| `UPSTASH_REDIS_REST_URL` | Upstash Redis URL |
| `UPSTASH_REDIS_REST_TOKEN` | Upstash Redis token |

### Example `.env`

```env
# Required: select your provider
AI_PROVIDER=anthropic
ANTHROPIC_API_KEY=sk-ant-...

# Optional: use OpenAI for cheaper classification
AI_CLASSIFIER_PROVIDER=openai
OPENAI_API_KEY=sk-...
AI_CLASSIFIER_MODEL=gpt-4o-mini

# Optional: persistent memory
UPSTASH_REDIS_REST_URL=https://...upstash.io
UPSTASH_REDIS_REST_TOKEN=...
```

---

## Basic Usage

### 1. Simple chat with memory

```typescript
import { createMastraFromEnv } from '@vue-firebase-express/agent';

const mastra = await createMastraFromEnv();
const agent = mastra.getAgent('assistant');

// Each user gets their own memory thread
const result = await agent.generate('What time is it in Jakarta?', {
  memory: { thread: userId },
});
console.log(result.text);
```

### 2. Research workflow (classify → context → answer)

```typescript
const run = mastra.getWorkflow('researchWorkflow').createRun();
await run.start({
  inputData: {
    query: 'What is your refund policy?',
    threadId: userId,
  },
});
const output = run.result; // { answer, sources, intent }
```

### 3. Programmatic provider config (no env vars needed)

```typescript
import { createMastraFromEnv } from '@vue-firebase-express/agent';

const mastra = await createMastraFromEnv({
  provider: 'anthropic',
  model: 'claude-opus-4-7',           // premium model for assistant
  classifierProvider: 'openai',
  classifierModel: 'gpt-4o-mini',     // cheap model for classification
  overrides: {
    assistantInstructions: 'Always respond in Bahasa Indonesia.',
  },
});
```

### 4. Full manual config (maximum control)

```typescript
import { createMastraInstance } from '@vue-firebase-express/agent';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';

const mastra = createMastraInstance({
  model: createAnthropic({ apiKey: '...' })('claude-sonnet-4-6'),
  classifierModel: createOpenAI({ apiKey: '...' })('gpt-4o-mini'),
  upstash: { url: process.env.UPSTASH_REDIS_REST_URL!, token: process.env.UPSTASH_REDIS_REST_TOKEN! },
  assistantInstructions: 'You are a support agent for Acme Corp.',
});
```

---

## RAG Integration

Connect your existing `VectorDatabase` to enable semantic search in both the assistant and the research workflow.

```typescript
import { createMastraFromEnv, type KnowledgeSearcher } from '@vue-firebase-express/agent';
import { AdminClientProvider } from '../../shared/src/providers/AdminClientProvider';
import { AdminVectorProvider } from '../../adapters/vector/AdminVectorProvider';
import { GeminiAdapter } from '../../adapters/ai/GeminiAdapter';
import { ArticleDatabase } from '../src/db/ArticleDatabase'; // your VectorDatabase<Article>

const gemini = new GeminiAdapter({ apiKey: process.env.GEMINI_API_KEY! });
const articleDb = new ArticleDatabase({
  provider: new AdminClientProvider({ context: { auth: { uid: 'system' } } }),
  vectorProvider: new AdminVectorProvider(),
});

const searcher: KnowledgeSearcher = {
  embed: (text) => gemini.embed(text).then((r) => r[0]),
  search: (vec, limit) =>
    articleDb
      .findSimilar(vec, { limit })
      .then((r) => r.map((x) => ({ id: x.item.id, content: x.item.body, score: x.distance }))),
};

const mastra = await createMastraFromEnv({
  provider: 'anthropic',
  overrides: { knowledgeSearcher: searcher },
});
```

---

## Wiring into Cloud Functions / Express

### Cloud Functions

```typescript
// packages/functions/src/index.ts
import { createMastraFromEnv } from '@vue-firebase-express/agent';
import { CloudFunctionsAdapter } from '../../adapters/backend/cloud-functions/src';

let _mastra: Awaited<ReturnType<typeof createMastraFromEnv>>;
async function getMastra() {
  _mastra ??= await createMastraFromEnv();
  return _mastra;
}

adapter.registerCallable('chat', requireAuth(async (request) => {
  const mastra = await getMastra();
  const agent = mastra.getAgent('assistant');
  const result = await agent.generate(request.data.message, {
    memory: { thread: request.auth!.uid },
  });
  return { text: result.text };
}));

adapter.registerCallable('research', requireAuth(async (request) => {
  const mastra = await getMastra();
  const run = mastra.getWorkflow('researchWorkflow').createRun();
  await run.start({ inputData: { query: request.data.query, threadId: request.auth!.uid } });
  return run.result;
}));
```

### Express

```typescript
// packages/adapters/backend/express/src/server.ts
import { createMastraFromEnv } from '@vue-firebase-express/agent';

const mastra = await createMastraFromEnv();

app.post('/api/chat', async (req, res) => {
  const agent = mastra.getAgent('assistant');
  const result = await agent.generate(req.body.message, {
    memory: { thread: req.user!.uid },
  });
  res.json({ text: result.text });
});
```

---

## Adding Custom Tools

```typescript
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';

const getUserOrdersTool = createTool({
  id: 'get-user-orders',
  description: 'Fetches the authenticated user's recent orders from Firestore.',
  inputSchema: z.object({ limit: z.number().int().min(1).max(20).optional() }),
  outputSchema: z.object({ orders: z.array(z.object({ id: z.string(), total: z.number() })) }),
  execute: async (inputData) => {
    // query Firestore here
    return { orders: [] };
  },
});

// Pass it in when creating the instance:
createMastraInstance({
  model: ...,
  // agents wired via createAssistantAgent receive these tools automatically
});

// Or extend the agent directly:
import { createAssistantAgent } from '@vue-firebase-express/agent';
const agent = createAssistantAgent({
  model: ...,
  extraInstructions: 'You can look up user orders when asked.',
  // add tools by modifying createAssistantAgent options or subclassing
});
```

---

## Adding Custom Workflow Steps

```typescript
import { createStep } from '@mastra/core/workflows';
import { z } from 'zod';

const sendEmailStep = createStep({
  id: 'send-email',
  inputSchema: z.object({ to: z.string(), subject: z.string(), body: z.string() }),
  outputSchema: z.object({ sent: z.boolean() }),
  execute: async ({ inputData }) => {
    // call your email service
    return { sent: true };
  },
});
```

---

## Image Generation

Connect an `ImageGenerationPort` adapter to give the assistant a `generateImage` tool.

### OpenAI (DALL-E 3)

```typescript
import { createMastraInstance } from '@vue-firebase-express/agent';
import { OpenAIImageAdapter } from '../../adapters/image/OpenAIImageAdapter';

const mastra = createMastraInstance({
  model: ...,
  imageGenerator: new OpenAIImageAdapter({ apiKey: process.env.OPENAI_API_KEY! }),
});
```

### Higgsfield

```typescript
import { HiggsFieldImageAdapter } from '../../adapters/image/HiggsFieldImageAdapter';

const mastra = createMastraInstance({
  model: ...,
  imageGenerator: new HiggsFieldImageAdapter({
    apiKey: process.env.HIGGSFIELD_API_KEY!,
    defaultModel: 'imagen', // override per-call via options.model
  }),
});
```

Direct use (without Mastra):

```typescript
const adapter = new HiggsFieldImageAdapter({ apiKey: process.env.HIGGSFIELD_API_KEY! });

// Blocking — waits until the image is ready (~5–30s)
const images = await adapter.generate('a cat on the moon', { model: 'imagen', n: 1 });
console.log(images[0].url);

// Two-step — for Cloud Functions where blocking is a concern
const jobId = await adapter.startJob('a cat on the moon');
// store jobId, return to client ...
const images2 = await adapter.pollJob(jobId); // call from a second endpoint
```

---

## Video Generation

Connect a `VideoGenerationPort` adapter to give the assistant a `generateVideo` tool.

### Higgsfield (Seadream, Kling, Nano, Banana)

```env
HIGGSFIELD_API_KEY=sk-...
```

```typescript
import { createMastraInstance } from '@vue-firebase-express/agent';
import { HiggsFieldAdapter } from '../../adapters/video/HiggsFieldAdapter';

const mastra = createMastraInstance({
  model: ...,
  videoGenerator: new HiggsFieldAdapter({
    apiKey: process.env.HIGGSFIELD_API_KEY!,
    defaultModel: 'seadream', // or 'kling', 'nano', 'banana'
  }),
});

// The agent now has a generateVideo tool — user can say "make a video of a sunset"
const agent = mastra.getAgent('assistant');
const result = await agent.generate('Create a 5-second video of waves crashing on a beach', {
  memory: { thread: userId },
});
```

Direct use (without Mastra):

```typescript
const adapter = new HiggsFieldAdapter({ apiKey: process.env.HIGGSFIELD_API_KEY! });

// Blocking — polls until the video is ready (30–120s typical)
const video = await adapter.generate('waves crashing on a beach', {
  model: 'kling',
  duration: 5,
  aspectRatio: '16:9',
});
console.log(video.url);

// Image-to-video
const video2 = await adapter.generate('animate this landscape', {
  model: 'seadream',
  referenceImage: 'https://example.com/landscape.jpg',
});

// Two-step — for Cloud Functions
const jobId = await adapter.startJob('waves crashing', { model: 'nano' });
// store jobId, return to client ...
const video3 = await adapter.pollJob(jobId); // call from a second endpoint
```

### Cloudflare Image Worker (self-hosted)

A self-hosted Cloudflare Worker that proxies Cloudflare Workers AI image models (Flux, SDXL, Dreamshaper).
Deploy your own instance from [dotusmanali/Cloudflare-Image-Worker](https://github.com/dotusmanali/Cloudflare-Image-Worker), then point the adapter at it.

```env
CLOUDFLARE_IMAGE_WORKER_URL=https://cf-image.your-subdomain.workers.dev
CLOUDFLARE_IMAGE_WORKER_KEY=your-worker-api-key   # optional if worker has no API_KEY set
```

```typescript
import { CloudflareImageWorkerAdapter } from '../../adapters/image/CloudflareImageWorkerAdapter';

const mastra = createMastraInstance({
  model: ...,
  imageGenerator: new CloudflareImageWorkerAdapter({
    workerUrl: process.env.CLOUDFLARE_IMAGE_WORKER_URL!,
    apiKey: process.env.CLOUDFLARE_IMAGE_WORKER_KEY,   // omit if open access
    defaultModel: '@cf/black-forest-labs/flux-1-schnell',
  }),
});
```

Direct use with Cloudflare-specific options:

```typescript
import { CloudflareImageWorkerAdapter } from '../../adapters/image/CloudflareImageWorkerAdapter';

const adapter = new CloudflareImageWorkerAdapter({
  workerUrl: process.env.CLOUDFLARE_IMAGE_WORKER_URL!,
  apiKey: process.env.CLOUDFLARE_IMAGE_WORKER_KEY,
});

// Basic generation — returns base64 PNG in images[0].b64
const images = await adapter.generate('a dragon over mountains at sunset');

// With Cloudflare-specific tuning options
const images2 = await adapter.generate('a cyberpunk city at night', {
  model: '@cf/bytedance/stable-diffusion-xl-lightning',
  numInferenceSteps: 8,
  guidanceScale: 9.0,
  negativePrompt: 'blurry, low quality, watermark',
  n: 2,
});

// Discover available models on your worker
const models = await adapter.listModels();
console.log(models);
// ['@cf/black-forest-labs/flux-1-schnell', '@cf/stabilityai/stable-diffusion-xl-base-1.0', ...]
```

Available models:

| Model ID | Description |
|---|---|
| `@cf/black-forest-labs/flux-1-schnell` | Default — best overall |
| `@cf/black-forest-labs/flux-2-klein-9b` | Newer Flux variant |
| `@cf/bytedance/stable-diffusion-xl-lightning` | Fast generation |
| `@cf/stabilityai/stable-diffusion-xl-base-1.0` | Higher quality |
| `@cf/lykon/dreamshaper-8-lcm` | Art style |

> Note: this worker always returns base64 PNG (`GeneratedImage.b64`). `GeneratedImage.url` will be `undefined`.

---

### Using both image and video together

Both adapters share the same API key:

```typescript
import { HiggsFieldImageAdapter } from '../../adapters/image/HiggsFieldImageAdapter';
import { HiggsFieldAdapter } from '../../adapters/video/HiggsFieldAdapter';

const apiKey = process.env.HIGGSFIELD_API_KEY!;

const mastra = createMastraInstance({
  model: ...,
  imageGenerator: new HiggsFieldImageAdapter({ apiKey }),
  videoGenerator: new HiggsFieldAdapter({ apiKey, defaultModel: 'kling' }),
});
```

---

## Defaults by Provider

| Provider | Default assistant model | Default classifier model |
|---|---|---|
| `anthropic` | `claude-sonnet-4-6` | same |
| `openai` | `gpt-4o` | same |
| `gemini` | `gemini-1.5-flash` | same |

Recommended cost-saving setup:
```env
AI_PROVIDER=anthropic
ANTHROPIC_API_KEY=...
AI_CLASSIFIER_PROVIDER=openai
OPENAI_API_KEY=...
AI_CLASSIFIER_MODEL=gpt-4o-mini
```
