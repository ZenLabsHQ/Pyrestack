import * as admin from 'firebase-admin';
import { z } from 'zod';
import { CloudFunctionsAdapter } from '@vue-firebase-express/adapter-cloud-functions';
import {
  withErrorHandling,
  requireAdmin,
  withAuth,
  withValidation,
  UserDatabase,
} from '@vue-firebase-express/shared';
import { AdminClientProvider } from '../../shared/src/providers/AdminClientProvider';
import { initSentry, captureError } from '../../shared/src/helpers/sentry';

// Must run before adapter construction so Sentry is ready for all handlers.
// No-op when SENTRY_DSN env var is absent (local dev, CI, emulator runs).
initSentry();

admin.initializeApp();

/**
 * ─── How to choose what to register ──────────────────────────────────────────
 *
 * registerCallable(name, handler)
 *   Use for ALL app operations — create, read, update, delete.
 *   Always POST under the hood. Auth handled automatically.
 *   Wrap with withValidation(Schema, handler) for runtime input safety.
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
 */

const adapter = new CloudFunctionsAdapter({
  region: 'us-central1',
  onError: (err, ctx) => captureError(err, ctx as Record<string, unknown>),
});

// ─── Input schemas ────────────────────────────────────────────────────────────

const CreatePostSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200),
  body:  z.string().min(1, 'Body is required'),
});

const UpdatePostSchema = z.object({
  postId: z.string().min(1),
  title:  z.string().min(1).max(200).optional(),
  body:   z.string().min(1).optional(),
});

const DeletePostSchema = z.object({
  postId: z.string().min(1),
});

const ApproveUserSchema = z.object({
  userId: z.string().min(1),
});

// ─── Register functions below ─────────────────────────────────────────────────

// ── Public callable (no auth) ─────────────────────────────────────────────────
adapter.registerCallable('ping', async () => ({
  pong: true,
  timestamp: new Date().toISOString(),
}));

// ── Read (auth required) ──────────────────────────────────────────────────────
adapter.registerCallable('getProfile', (_data, ctx) =>
  withAuth(ctx, async (uid) => {
    return new UserDatabase({ provider: new AdminClientProvider({ context: { auth: { uid } } }) }).get(uid);
  }),
);

// ── Create ────────────────────────────────────────────────────────────────────
adapter.registerCallable(
  'createPost',
  withValidation(CreatePostSchema, (data, ctx) =>
    withAuth(ctx, async (uid) => {
      const ref = admin.firestore().collection('posts').doc();
      await ref.set({ id: ref.id, title: data.title, body: data.body, authorId: uid, createdAt: new Date() });
      return { id: ref.id };
    }),
  ),
);

// ── Update ────────────────────────────────────────────────────────────────────
adapter.registerCallable(
  'updatePost',
  withValidation(UpdatePostSchema, (data, ctx) =>
    withAuth(ctx, async (uid) => {
      const ref = admin.firestore().collection('posts').doc(data.postId);
      const snap = await ref.get();
      if (!snap.exists) throw new Error('Post not found');
      if ((snap.data() as { authorId: string }).authorId !== uid) throw new Error('Forbidden');
      await ref.update({
        ...(data.title && { title: data.title }),
        ...(data.body  && { body:  data.body  }),
        updatedAt: new Date(),
      });
      return { ok: true };
    }),
  ),
);

// ── Delete ────────────────────────────────────────────────────────────────────
adapter.registerCallable(
  'deletePost',
  withValidation(DeletePostSchema, (data, ctx) =>
    withAuth(ctx, async (uid) => {
      const ref = admin.firestore().collection('posts').doc(data.postId);
      const snap = await ref.get();
      if (!snap.exists) throw new Error('Post not found');
      if ((snap.data() as { authorId: string }).authorId !== uid) throw new Error('Forbidden');
      await ref.delete();
      return { ok: true };
    }),
  ),
);

// ── Admin-only operation ──────────────────────────────────────────────────────
adapter.registerCallable(
  'approveUser',
  withValidation(ApproveUserSchema, (data, ctx) =>
    withErrorHandling(async () => {
      requireAdmin(ctx);
      await admin.firestore().collection('users').doc(data.userId).update({ approved: true });
      return { ok: true };
    }),
  ),
);

// ── Raw HTTP route (webhook) ──────────────────────────────────────────────────
adapter.registerRoute('GET', '/health', async (_req, res) => {
  res.json({ status: 'ok' });
});

adapter.registerRoute('POST', '/webhooks/stripe', async (req, res) => {
  const sig = req.headers['stripe-signature'];
  if (!sig) { res.status(400).json({ error: 'missing signature' }); return; }
  // TODO: verify Stripe signature, handle event
  res.json({ received: true });
});

// ── Scheduled function ────────────────────────────────────────────────────────
adapter.registerScheduled('dailyCleanup', 'every 24 hours', async (_event) => {
  // e.g. archive old records, send digest emails
});

// ─────────────────────────────────────────────────────────────────────────────

export = adapter.getExports();
