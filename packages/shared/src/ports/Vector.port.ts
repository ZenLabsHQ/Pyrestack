export type DistanceMeasure = 'COSINE' | 'EUCLIDEAN' | 'DOT_PRODUCT';

export interface FindNearestOptions {
  limit?: number;
  distanceMeasure?: DistanceMeasure;
}

export interface VectorSearchResult {
  id: string;
  data: Record<string, unknown>;
  distance: number;
}

/**
 * Provider port for Firestore vector similarity search.
 * Implemented by AdminVectorProvider (server-side) and BrowserVectorProvider (client-side).
 *
 * Requires a Firestore vector index on the embedding field.
 * Create it via: firebase firestore:indexes --project your-project
 */
export interface VectorProviderPort {
  /** Returns the k nearest documents to the given vector. */
  findNearest(
    collection: string,
    field: string,
    vector: number[],
    options?: FindNearestOptions,
  ): Promise<VectorSearchResult[]>;
  /**
   * Stores a vector embedding on an existing document.
   * Uses the SDK-appropriate sentinel (FieldValue.vector() for admin, plain array for browser).
   */
  storeVector(collection: string, id: string, field: string, vector: number[]): Promise<void>;
}
