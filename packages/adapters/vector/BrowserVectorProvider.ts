/**
 * Client-side Firestore vector provider using the Firebase JS SDK (v11+).
 *
 * Requires a Firestore vector index — same index as AdminVectorProvider.
 * findNearest() is available in Firebase JS SDK v11.0.0+.
 */
import type { FirebaseApp } from 'firebase/app';
import { getFirestore, collection, getDocs, doc, setDoc } from 'firebase/firestore';
import type { VectorProviderPort, FindNearestOptions, VectorSearchResult } from '@vue-firebase-express/shared';

export class BrowserVectorProvider implements VectorProviderPort {
  private readonly app: FirebaseApp;

  constructor(app: FirebaseApp) {
    this.app = app;
  }

  async findNearest(
    collectionName: string,
    field: string,
    vector: number[],
    options?: FindNearestOptions,
  ): Promise<VectorSearchResult[]> {
    const { findNearest: fbFindNearest } = await import('firebase/firestore');
    const db = getFirestore(this.app);
    const coll = collection(db, collectionName);

    const vectorQuery = fbFindNearest(coll, field, vector as unknown as Parameters<typeof fbFindNearest>[2], {
      limit: options?.limit ?? 10,
      distanceMeasure: options?.distanceMeasure ?? 'COSINE',
      distanceResultField: '__distance',
    });

    const snapshot = await getDocs(vectorQuery);
    return snapshot.docs.map((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      const distance = (data.__distance as number) ?? 0;
      const { __distance: _ignored, ...rest } = data;
      return { id: docSnap.id, data: rest, distance };
    });
  }

  async storeVector(collectionName: string, id: string, field: string, vector: number[]): Promise<void> {
    const db = getFirestore(this.app);
    // Browser SDK accepts number[] directly — Firestore auto-converts to vector type.
    await setDoc(doc(db, collectionName, id), { [field]: vector }, { merge: true });
  }
}
