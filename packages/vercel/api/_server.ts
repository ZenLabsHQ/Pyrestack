// Local dev entry point — starts the Express server directly without Vercel CLI.
// Usage: yarn workspace @pyrestack/vercel dev:local
// This file is NOT deployed to Vercel (vercel.json only routes to api/index.ts).
import app from './index.js';

const port = parseInt(process.env.PORT ?? '3001');
app.listen(port, () => {
  console.log(`[vercel/dev] API listening on http://localhost:${port}`);
  console.log(`[vercel/dev] Test: curl http://localhost:${port}/health`);
  console.log(`[vercel/dev] Test: curl -X POST http://localhost:${port}/__callable/ping`);
});
