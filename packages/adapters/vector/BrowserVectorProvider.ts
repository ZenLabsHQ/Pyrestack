/* eslint-disable @typescript-eslint/no-unused-vars */
/**
 * Client-side Firestore vector provider using the Firebase JS SDK.
 *
 * NOTE: The Firestore browser SDK does NOT support vector similarity search
 * (findNearest). That API exists only in firebase-admin (server-side).
 *
 * Use AdminVectorProvider on the server and expose the search as a backend
 * callable, then call it from the browser via your BackendPort client.
 *
 * storeVector() works fine from the browser — use it to write embeddings.
 */
import type { FirebaseApp } from 'firebase/app';
import { getFirestore, doc, setDoc } from 'firebase/firestore';
import type { VectorProviderPort, FindNearestOptions, VectorSearchResult } from '@vue-firebase-express/shared';

export class BrowserVectorProvider implements VectorProviderPort {
  private readonly app: FirebaseApp;

  constructor(app: FirebaseApp) {
    this.app = app;
  }

  findNearest(
    _collectionName: string,
    _field: string,
    _vector: number[],
    _options?: FindNearestOptions,
  ): Promise<VectorSearchResult[]> {
    throw new Error(
      'BrowserVectorProvider does not support findNearest. ' +
      'Vector similarity search requires firebase-admin (server-side). ' +
      'Expose an AdminVectorProvider search as a backend callable and call it from the browser.',
    );
  }

  async storeVector(collectionName: string, id: string, field: string, vector: number[]): Promise<void> {
    const db = getFirestore(this.app);
    await setDoc(doc(db, collectionName, id), { [field]: vector }, { merge: true });
  }
}
