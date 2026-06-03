// Pattern source: training-portal/packages/shared/src/db/database.ts
import type {
  DatabaseProviderPort,
  DocumentSnapshot,
  QueryBuilderPort,
  UnsubscribeFn,
  QuerySnapshotCallback,
  DocumentSnapshotCallback,
} from '../ports/DatabaseProvider.port';
import type { ID, Model, Optional } from '../models/models';

export interface DatabaseOptions {
  provider: DatabaseProviderPort;
}

function toObj<T extends Model>(snap: DocumentSnapshot): T | null {
  if (!snap.exists) return null;
  return { ...snap.data(), id: snap.id } as T;
}

/**
 * Abstract base for all entity database classes.
 * Constructor copies the provider so each DB instance owns its collection config.
 * Pattern source: training-portal/packages/shared/src/db/database.ts
 */
export abstract class BaseDatabase<T extends Model> {
  protected provider: DatabaseProviderPort;

  constructor(options: DatabaseOptions) {
    // copy() ensures each Database instance has its own collection name
    // without mutating the original provider — mirrors training-portal exactly
    this.provider = options.provider.copy();
    this.provider.setCollectionName(this.collectionName());
  }

  abstract collectionName(): string;

  async get(id: ID): Promise<T | null> {
    const snap = await this.provider.get(id);
    return toObj<T>(snap);
  }

  async create(params: Optional<T>): Promise<T> {
    const user = await this.provider.getCurrentUser();
    const id = (params.id as string | undefined) ?? this.provider.newId();
    const now = new Date();
    const data: Record<string, unknown> = {
      ...params,
      id,
      createdAt: now,
      updatedAt: now,
      createdById: user?.uid ?? '',
      createdBy: { id: user?.uid ?? '', name: user?.displayName ?? '', email: user?.email ?? '' },
      updatedById: user?.uid ?? '',
      updatedBy: { id: user?.uid ?? '', name: user?.displayName ?? '', email: user?.email ?? '' },
      isDeleted: false,
      deletedAt: null,
      deletedById: '',
      deletedBy: { id: '', name: '', email: '' },
    };
    await this.provider.set(id, data, { merge: true });
    const created = await this.get(id);
    if (!created) throw new Error(`[BaseDatabase] Failed to read back created document: ${id}`);
    return created;
  }

  async update(id: ID, data: Optional<T>): Promise<void> {
    const user = await this.provider.getCurrentUser();
    await this.provider.set(
      id,
      {
        ...data,
        updatedAt: new Date(),
        updatedById: user?.uid ?? '',
        updatedBy: { id: user?.uid ?? '', name: user?.displayName ?? '', email: user?.email ?? '' },
      },
      { merge: true }
    );
  }

  /** Soft-delete: sets isDeleted=true, retains the document in Firestore. */
  async delete(id: ID): Promise<void> {
    const user = await this.provider.getCurrentUser();
    await this.provider.set(
      id,
      {
        isDeleted: true,
        deletedAt: new Date(),
        deletedById: user?.uid ?? '',
        deletedBy: { id: user?.uid ?? '', name: user?.displayName ?? '', email: user?.email ?? '' },
      },
      { merge: true }
    );
  }

  /** Hard-delete: permanently removes the Firestore document. */
  async hardDelete(id: ID): Promise<void> {
    await this.provider.deleteDoc(id);
  }

  async list(
    queryFn?: QueryBuilderPort | ((qb: QueryBuilderPort) => QueryBuilderPort)
  ): Promise<T[]> {
    let qb: QueryBuilderPort | undefined;
    if (typeof queryFn === 'function') {
      qb = queryFn(this.provider.query());
    } else {
      qb = queryFn;
    }
    const built = qb ? await qb.build() : undefined;
    const snaps = await this.provider.list(built);
    return snaps.map((s) => toObj<T>(s)).filter((v): v is T => v !== null);
  }

  async count(queryFn?: (qb: QueryBuilderPort) => QueryBuilderPort): Promise<number> {
    const qb = queryFn ? queryFn(this.provider.query()) : undefined;
    const built = qb ? await qb.build() : undefined;
    return this.provider.count(built);
  }

  watch(
    callback: (items: T[]) => void,
    queryFn?: QueryBuilderPort | ((qb: QueryBuilderPort) => QueryBuilderPort)
  ): UnsubscribeFn {
    let qb: QueryBuilderPort | undefined;
    if (typeof queryFn === 'function') {
      qb = queryFn(this.provider.query());
    } else {
      qb = queryFn;
    }

    const snapshotCallback: QuerySnapshotCallback = (snaps) => {
      callback(snaps.map((s) => toObj<T>(s)).filter((v): v is T => v !== null));
    };

    if (qb) {
      let unsub: UnsubscribeFn | undefined;
      qb.build().then((q) => {
        unsub = this.provider.watch(snapshotCallback, q);
      });
      return () => unsub?.();
    }
    return this.provider.watch(snapshotCallback);
  }

  watchOne(id: ID, callback: (item: T | null) => void): UnsubscribeFn {
    const cb: DocumentSnapshotCallback = (snap) => {
      callback(snap ? toObj<T>(snap) : null);
    };
    return this.provider.watchOne(id, cb);
  }

  async increment(id: ID, field: string, amount: number): Promise<void> {
    await this.provider.update(id, { [field]: this.provider.incrementValue(amount) });
  }
}
