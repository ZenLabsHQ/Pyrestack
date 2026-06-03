// Pattern source: training-portal/packages/functions/src/index.ts
// All functions are registered via CloudFunctionsAdapter and exported via getExports().
// This file compiles to CommonJS (see tsconfig: "module": "commonjs").

import * as admin from 'firebase-admin';
import { CloudFunctionsAdapter } from '@vue-firebase-express/adapter-cloud-functions';

admin.initializeApp();

const adapter = new CloudFunctionsAdapter();

// ─── Register functions below ─────────────────────────────────────────────────

adapter.registerCallable('ping', async (_data, _ctx) => {
  return { pong: true, timestamp: new Date().toISOString() };
});

// Example HTTP endpoint:
// adapter.registerRoute('GET', '/health', async (_req, res) => {
//   res.json({ status: 'ok' });
// });

// Example scheduled function:
// adapter.registerScheduled('dailyReport', 'every 24 hours', async () => {
//   // run daily job
// });

// ─────────────────────────────────────────────────────────────────────────────

export = adapter.getExports();
