import type { Model, Optional, ID } from '../models/models';
import type { DatabaseProviderPort } from '../ports/DatabaseProvider.port';
import type { VectorProviderPort, FindNearestOptions, VectorSearchResult } from '../ports/Vector.port';
import { BaseDatabase } from './BaseDatabase';
import { convertTimestamps } from '../helpers/timestamp';

export interface VectorModel extends Model {
  /** Stored as a Firestore Vector type — use storeEmbedding() to write it correctly. */
  embedding?: number[];
}

export interface VectorDatabaseOptions {
  provider: DatabaseProviderPort;
  vectorProvider: VectorProviderPort;
}

export interface SimilarityResult<T> {
  item: T;
  distance: number;
}

/**
 * Extends BaseDatabase with Firestore vector similarity search.
 *
 * Prerequisites:
 *  1. A Firestore vector index on the field returned by vectorField().
 *  2. Embeddings stored via storeEmbedding() (uses the correct SDK sentinel).
 *
 * Usage (server-side):
 *   const db = new PostsVectorDatabase({
 *     provider: new AdminClientProvider({ context }),
 *     vectorProvider: new AdminVectorProvider(),
 *   });
 *   const results = await db.findSimilar(embedding, { limit: 5 });
 */
export abstract class VectorDatabase<T extends VectorModel> extends BaseDatabase<T> {
  private readonly vectorProvider: VectorProviderPort;

  constructor(options: VectorDatabaseOptions) {
    super({ provider: options.provider });
    this.vectorProvider = options.vectorProvider;
  }

  /** Name of the Firestore field that holds the embedding vector. Default: 'embedding'. */
  vectorField(): string {
    return 'embedding';
  }

  /**
   * Writes an embedding to an existing document using the SDK-correct sentinel.
   * Must be called after the document is created via create() or BaseDatabase methods.
   */
  async storeEmbedding(id: ID, embedding: number[]): Promise<void> {
    await this.vectorProvider.storeVector(this.collectionName(), id, this.vectorField(), embedding);
  }

  /**
   * Creates a document and immediately stores its embedding.
   * Equivalent to create() + storeEmbedding() in one call.
   */
  async createWithEmbedding(params: Optional<T>, embedding: number[]): Promise<T> {
    const created = await this.create(params);
    await this.storeEmbedding(created.id, embedding);
    return created;
  }

  /**
   * Returns the k nearest documents to the given query embedding.
   * Soft-deleted documents (isDeleted=true) are excluded by default.
   */
  async findSimilar(
    embedding: number[],
    options?: FindNearestOptions & { includeDeleted?: boolean },
  ): Promise<SimilarityResult<T>[]> {
    const raw = await this.vectorProvider.findNearest(
      this.collectionName(),
      this.vectorField(),
      embedding,
      { limit: options?.limit, distanceMeasure: options?.distanceMeasure },
    );

    return raw
      .map((r) => ({ item: fromVectorResult<T>(r), distance: r.distance }))
      .filter((r) => options?.includeDeleted || !r.item.isDeleted);
  }
}

function fromVectorResult<T extends VectorModel>(r: VectorSearchResult): T {
  return convertTimestamps({ id: r.id, ...r.data }) as T;
}
