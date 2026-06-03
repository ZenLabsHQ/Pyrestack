/**
 * Service account helper for Express/Bun environments.
 *
 * Cloud Functions: skip this — credentials are automatic (ADC via metadata server).
 * Express / Bun:   call initAdmin() once before any firebase-admin usage.
 *
 * Credential resolution order:
 *   1. SERVICE_ACCOUNT_JSON  — inline JSON string (ideal for Docker secrets / env vars)
 *   2. SERVICE_ACCOUNT_PATH  — file path to service account JSON
 *   3. GOOGLE_APPLICATION_CREDENTIALS — picked up automatically by ADC
 *   4. Platform ADC           — works automatically in Cloud Run, GKE, GCE
 *
 * Example (packages/<name>/src/index.ts):
 *   import { initAdmin } from '@vue-firebase-express/shared/src/helpers/initAdmin';
 *   import { ExpressAdapter } from '@vue-firebase-express/adapter-express';
 *
 *   initAdmin();   // must be before any other firebase-admin usage
 *
 *   const adapter = new ExpressAdapter({
 *     verifyToken: (token) => require('firebase-admin').auth().verifyIdToken(token),
 *   });
 */

// firebase-admin is a server-only optional peer dep — loaded at runtime via require
// eslint-disable-next-line @typescript-eslint/no-require-imports
const admin = require('firebase-admin') as typeof import('firebase-admin');

export interface InitAdminOptions {
  /** GCS bucket for firebase-admin storage (e.g. "my-project.appspot.com"). */
  storageBucket?: string;
  /** Firestore database ID if not "(default)". */
  databaseURL?: string;
}

export function initAdmin(options: InitAdminOptions = {}): ReturnType<typeof admin.app> {
  if (admin.apps.length > 0) return admin.app();

  const serviceAccountJson = process.env.SERVICE_ACCOUNT_JSON;
  const serviceAccountPath = process.env.SERVICE_ACCOUNT_PATH;

  let credential: ReturnType<typeof admin.credential.applicationDefault>;

  if (serviceAccountJson) {
    credential = admin.credential.cert(JSON.parse(serviceAccountJson) as import('firebase-admin').ServiceAccount);
  } else if (serviceAccountPath) {
    credential = admin.credential.cert(serviceAccountPath);
  } else {
    // Uses GOOGLE_APPLICATION_CREDENTIALS env var if set, otherwise platform ADC
    credential = admin.credential.applicationDefault();
  }

  return admin.initializeApp({ credential, ...options });
}
