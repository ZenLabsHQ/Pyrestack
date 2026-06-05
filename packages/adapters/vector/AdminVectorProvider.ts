/**
 * Server-side Firestore vector provider using firebase-admin.
 *
 * Requires a Firestore vector index. Create one in firebase.indexes.json:
 *   {
 *     "collectionGroup": "posts",
 *     "queryScope": "COLLECTION",
 *     "fields": [{ "fieldPath": "embedding", "vectorConfig": { "dimension": 1536, "flat": {} } }]
 *   }
 *
 * Dimension must match the model used (OpenAI text-embedding-3-small = 1536, Gemini = 768).
 */
import type { VectorProviderPort, FindNearestOptions, VectorSearchResult } from '@vue-firebase-express/shared';

export class AdminVectorProvider implements VectorProviderPort {
  async findNearest(
    collection: string,
    field: string,
    vector: number[],
    options?: FindNearestOptions,
  ): Promise<VectorSearchResult[]> {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const admin = require('firebase-admin') as typeof import('firebase-admin');
    const db = admin.firestore();
    const ref = db.collection(collection);

    const vectorQuery = ref.findNearest({
      vectorField: field,
      queryVector: admin.firestore.FieldValue.vector(vector),
      limit: options?.limit ?? 10,
      distanceMeasure: (options?.distanceMeasure ?? 'COSINE') as 'COSINE' | 'EUCLIDEAN' | 'DOT_PRODUCT',
      distanceResultField: '__distance',
    });

    const snapshot = await vectorQuery.get();
    return snapshot.docs.map((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      const distance = (data.__distance as number) ?? 0;
      const { __distance: _ignored, ...rest } = data;
      return { id: docSnap.id, data: rest, distance };
    });
  }

  async storeVector(collection: string, id: string, field: string, vector: number[]): Promise<void> {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const admin = require('firebase-admin') as typeof import('firebase-admin');
    await admin.firestore()
      .collection(collection)
      .doc(id)
      .set({ [field]: admin.firestore.FieldValue.vector(vector) }, { merge: true });
  }
}
