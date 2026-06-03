import * as admin from 'firebase-admin';
import { CloudFunctionsAdapter } from '@vue-firebase-express/adapter-cloud-functions';
import { withErrorHandling, requireAuth, requireAdmin, withAuth, UserDatabase } from '@vue-firebase-express/shared';
import { AdminClientProvider } from '../../shared/src/providers/AdminClientProvider';

admin.initializeApp();

/**
 * ─── How to choose what to register ──────────────────────────────────────────
 *
 * registerCallable(name, handler)
 *   Use for ALL app operations — create, read, update, delete.
 *   Always POST under the hood. Auth handled automatically.
 *   This is the standard pattern (like Firebase's onCall).
 *
 * registerRoute(method, path, handler)
 *   Use only for: webhooks (Stripe, GitHub), file uploads, or public REST APIs
 *   that need specific HTTP verbs/status codes (e.g. 204, 302).
 *   Auth is NOT automatic — check req.headers['authorization'] yourself.
 *
 * registerScheduled(name, cron, handler)
 *   Cloud Functions: triggers via Cloud Scheduler.
 *   Express / Bun:   exposes GET /__scheduled/<name> — call from GitHub Actions,
 *                    Cloud Scheduler, or any external cron that hits the URL.
 *
 * ─── Switching runtime ────────────────────────────────────────────────────────
 *
 * Swap the adapter — all registered callables/routes stay exactly the same:
 *
 *   Cloud Functions (default):
 *     const adapter = new CloudFunctionsAdapter({ region: 'us-central1' });
 *     ...
 *     export = adapter.getExports();
 *
 *   Express:
 *     import { initAdmin } from '@vue-firebase-express/shared/src/helpers/initAdmin';
 *     import { ExpressAdapter } from '@vue-firebase-express/adapter-express';
 *     initAdmin();   // reads SERVICE_ACCOUNT_JSON / SERVICE_ACCOUNT_PATH / GOOGLE_APPLICATION_CREDENTIALS
 *     const adapter = new ExpressAdapter({
 *       verifyToken: (t) => admin.auth().verifyIdToken(t),
 *     });
 *     ...
 *     void adapter.start(parseInt(process.env.PORT ?? '8080'));
 *
 *   Bun:
 *     import { BunAdapter } from '@vue-firebase-express/adapter-bun';
 *     const adapter = new BunAdapter({
 *       verifyToken: (t) => admin.auth().verifyIdToken(t),
 *     });
 *     ...
 *     void adapter.start(parseInt(process.env.PORT ?? '8080'));
 *
 * Run `yarn scaffold` → "Switch adapter" to swap without losing your registered functions.
 *
 * ─── Frontend: calling from Vue ───────────────────────────────────────────────
 *
 * // packages/app/src/helpers/api.ts
 * import { createCaller, apiConfigFromEnv } from '@shared/helpers/api';
 *
 * const config = apiConfigFromEnv(import.meta.env);
 * // .env.local: VITE_BACKEND=cloud-functions  (or express / bun)
 * // .env.local: VITE_BACKEND_URL=http://localhost:8080  (for express/bun)
 *
 * export const ping       = createCaller<void, { pong: boolean }>('ping', config);
 * export const getProfile = createCaller<void, User>('getProfile', config);
 * export const updateUser = createCaller<{ id: string; name: string }, User>('updateUser', config);
 * export const deletePost = createCaller<{ postId: string }, void>('deletePost', config);
 *
 * Auth is automatic — Firebase ID token is attached by the SDK (cloud-functions)
 * or by createCaller itself via getIdToken() (express/bun).
 */

const adapter = new CloudFunctionsAdapter({ region: 'us-central1' });

// ─── Register functions below ─────────────────────────────────────────────────

// ── Public callable (no auth) ─────────────────────────────────────────────────
adapter.registerCallable('ping', async () => ({
  pong: true,
  timestamp: new Date().toISOString(),
}));

// ── Read (auth required) ──────────────────────────────────────────────────────
// Use database classes from shared — they work with both AdminClientProvider (server) and BrowserClientProvider (client)
adapter.registerCallable('getProfile', (_data, ctx) =>
  withAuth(ctx, async (uid) => {
    return new UserDatabase({ provider: new AdminClientProvider({ context: { auth: { uid } } }) }).get(uid);
  }),
);

// ── Create ────────────────────────────────────────────────────────────────────
adapter.registerCallable('createPost', (data: { title: string; body: string }, ctx) =>
  withAuth(ctx, async (uid) => {
    const ref = admin.firestore().collection('posts').doc();
    await ref.set({ id: ref.id, title: data.title, body: data.body, authorId: uid, createdAt: new Date() });
    return { id: ref.id };
  }),
);

// ── Update ────────────────────────────────────────────────────────────────────
// Callables don't use HTTP verbs (PUT/PATCH) — the operation name carries the intent.
adapter.registerCallable('updatePost', (data: { postId: string; title?: string; body?: string }, ctx) =>
  withAuth(ctx, async (uid) => {
    const ref = admin.firestore().collection('posts').doc(data.postId);
    const snap = await ref.get();
    if (!snap.exists) throw new Error('Post not found');
    if ((snap.data() as { authorId: string }).authorId !== uid) throw new Error('Forbidden');
    await ref.update({ ...(data.title && { title: data.title }), ...(data.body && { body: data.body }), updatedAt: new Date() });
    return { ok: true };
  }),
);

// ── Delete ────────────────────────────────────────────────────────────────────
adapter.registerCallable('deletePost', (data: { postId: string }, ctx) =>
  withAuth(ctx, async (uid) => {
    const ref = admin.firestore().collection('posts').doc(data.postId);
    const snap = await ref.get();
    if (!snap.exists) throw new Error('Post not found');
    if ((snap.data() as { authorId: string }).authorId !== uid) throw new Error('Forbidden');
    await ref.delete();
    return { ok: true };
  }),
);

// ── Admin-only operation ──────────────────────────────────────────────────────
adapter.registerCallable('approveUser', (data: { userId: string }, ctx) =>
  withErrorHandling(async () => {
    requireAdmin(ctx); // throws ApiError(403) if token.admin !== true
    await admin.firestore().collection('users').doc(data.userId).update({ approved: true });
    return { ok: true };
  }),
);

// ── Raw HTTP route (webhook) ──────────────────────────────────────────────────
// Use registerRoute only for webhooks or endpoints that need raw HTTP semantics.
adapter.registerRoute('GET', '/health', async (_req, res) => {
  res.json({ status: 'ok' });
});

adapter.registerRoute('POST', '/webhooks/stripe', async (req, res) => {
  const sig = req.headers['stripe-signature'];
  if (!sig) { res.status(400).json({ error: 'missing signature' }); return; }
  // TODO: verify Stripe signature, handle event
  res.json({ received: true });
});

// ── Presigned upload URL (storage) ───────────────────────────────────────────
// Returns a signed PUT URL so the browser uploads directly to GCS (no server proxy).
// import { AdminStorageAdapter } from '@vue-firebase-express/adapter-firebase-storage/admin';
// adapter.registerCallable('getUploadUrl', (data: { path: string; contentType: string }, ctx) =>
//   withAuth(ctx, async () => {
//     const storage = new AdminStorageAdapter();
//     const url = await storage.getSignedUploadUrl(data.path, data.contentType);
//     return { url };
//   }),
// );

// ── Scheduled function ────────────────────────────────────────────────────────
// Cloud Functions: runs on Cloud Scheduler automatically.
// Express / Bun:   call GET /__scheduled/dailyCleanup from GitHub Actions / cron service.
adapter.registerScheduled('dailyCleanup', 'every 24 hours', async (_event) => {
  console.log('[dailyCleanup] running');
  // e.g. archive old records, send digest emails
});

// ─────────────────────────────────────────────────────────────────────────────

export = adapter.getExports();
