// Pattern source: training-portal/packages/shared/src/providers/admin-client-provider.ts
import type * as adminFirestore from 'firebase-admin/firestore';
import type {
  CurrentUserPort,
  DatabaseProviderPort,
  DocumentSnapshot,
  DocumentSnapshotCallback,
  OrderDirection,
  QueryBuilderPort,
  QueryPort,
  QuerySnapshotCallback,
  SetOptions,
  UnsubscribeFn,
  WhereOperator,
} from '../ports/DatabaseProvider.port';
import type { ID } from '../models/models';

type AdminFirestore = adminFirestore.Firestore;
type AdminCollectionRef = adminFirestore.CollectionReference;
type AdminQuery = adminFirestore.Query;
type AdminDocSnap = adminFirestore.DocumentSnapshot;
type AdminQueryDocSnap = adminFirestore.QueryDocumentSnapshot;
type AdminFieldValue = adminFirestore.FieldValue;

function wrapAdminSnapshot(snap: AdminDocSnap | AdminQueryDocSnap): DocumentSnapshot {
  return {
    id: snap.id,
    get exists() {
      return snap.exists;
    },
    data: () => snap.data() as Record<string, unknown> | undefined,
  };
}

export interface AdminClientProviderContext {
  auth?: { uid: string };
}

export interface AdminClientProviderOptions {
  context?: AdminClientProviderContext;
  collectionName?: string;
  parentPath?: string;
  db?: AdminFirestore;
}

class AdminQueryBuilder implements QueryBuilderPort {
  private ref: AdminQuery | AdminCollectionRef;

  constructor(ref: AdminQuery | AdminCollectionRef) {
    this.ref = ref;
  }

  where(field: string, op: WhereOperator, value: unknown): QueryBuilderPort {
    this.ref = this.ref.where(field, op as adminFirestore.WhereFilterOp, value);
    return this;
  }

  orderBy(field: string, direction: OrderDirection): QueryBuilderPort {
    this.ref = this.ref.orderBy(field, direction);
    return this;
  }

  limit(count: number): QueryBuilderPort {
    this.ref = this.ref.limit(count);
    return this;
  }

  startAfter(value: unknown): QueryBuilderPort {
    this.ref = this.ref.startAfter(value);
    return this;
  }

  endBefore(value: unknown): QueryBuilderPort {
    this.ref = this.ref.endBefore(value);
    return this;
  }

  async build(): Promise<QueryPort> {
    return { _query: this.ref };
  }
}

export class AdminClientProvider implements DatabaseProviderPort {
  private collectionName_: string;
  private parentPath_: string;
  private context_: AdminClientProviderContext | undefined;
  private db_: AdminFirestore | null;

  constructor(options: AdminClientProviderOptions = {}) {
    this.context_ = options.context;
    this.collectionName_ = options.collectionName ?? '';
    this.parentPath_ = options.parentPath ?? '';
    this.db_ = options.db ?? null;
  }

  private getDb(): AdminFirestore {
    if (this.db_) return this.db_;
    // Dynamic import via require — firebase-admin is a peer dep (server-side only)
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const admin = require('firebase-admin') as { firestore(): AdminFirestore };
    return admin.firestore();
  }

  setCollectionName(name: string): void {
    this.collectionName_ = name;
  }

  setParentPath(parentPath: string): void {
    this.parentPath_ = parentPath;
  }

  newId(): string {
    return this.getCollection().doc().id;
  }

  private getCollection(): AdminCollectionRef {
    if (!this.collectionName_) throw new Error('[AdminClientProvider] collectionName not set');
    const db = this.getDb();
    if (this.parentPath_) {
      return db.collection(`${this.parentPath_}/${this.collectionName_}`);
    }
    return db.collection(this.collectionName_);
  }

  private unwrapQuery(q?: QueryPort): AdminQuery | AdminCollectionRef {
    if (!q) return this.getCollection();
    return q._query as AdminQuery | AdminCollectionRef;
  }

  async get(id: ID): Promise<DocumentSnapshot> {
    const snap = await this.getCollection().doc(id).get();
    return wrapAdminSnapshot(snap);
  }

  async set(id: ID, data: Record<string, unknown>, options?: SetOptions): Promise<void> {
    const ref = this.getCollection().doc(id);
    if (options?.merge) {
      await ref.set(data, { merge: true });
    } else {
      await ref.set(data);
    }
  }

  async update(id: ID, data: Record<string, unknown>): Promise<void> {
    await this.getCollection().doc(id).update(data);
  }

  async add(data: Record<string, unknown>): Promise<string> {
    const ref = await this.getCollection().add(data);
    return ref.id;
  }

  async deleteDoc(id: ID): Promise<void> {
    await this.getCollection().doc(id).delete();
  }

  async list(query?: QueryPort): Promise<DocumentSnapshot[]> {
    const snap = await this.unwrapQuery(query).get();
    return snap.docs.map(wrapAdminSnapshot);
  }

  async count(query?: QueryPort): Promise<number> {
    const snap = await this.unwrapQuery(query).get();
    return snap.size;
  }

  incrementValue(value: number): unknown {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const admin = require('firebase-admin') as {
      firestore: { FieldValue: { increment(n: number): AdminFieldValue } };
    };
    return admin.firestore.FieldValue.increment(value);
  }

  async appendArray(id: ID, field: string, value: unknown): Promise<void> {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const admin = require('firebase-admin') as {
      firestore: { FieldValue: { arrayUnion(...elements: unknown[]): AdminFieldValue } };
    };
    await this.getCollection()
      .doc(id)
      .update({ [field]: admin.firestore.FieldValue.arrayUnion(value) });
  }

  async removeArray(id: ID, field: string, value: unknown): Promise<void> {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const admin = require('firebase-admin') as {
      firestore: { FieldValue: { arrayRemove(...elements: unknown[]): AdminFieldValue } };
    };
    await this.getCollection()
      .doc(id)
      .update({ [field]: admin.firestore.FieldValue.arrayRemove(value) });
  }

  async getCurrentUser(): Promise<CurrentUserPort | null> {
    if (!this.context_?.auth?.uid) return null;
    return {
      uid: this.context_.auth.uid,
      email: null,
      displayName: null,
    };
  }

  async getCurrentUserId(): Promise<string | null> {
    return this.context_?.auth?.uid ?? null;
  }

  query(): QueryBuilderPort {
    return new AdminQueryBuilder(this.getCollection());
  }

  copy(): DatabaseProviderPort {
    return new AdminClientProvider({
      context: this.context_,
      collectionName: this.collectionName_,
      parentPath: this.parentPath_,
      db: this.db_ ?? undefined,
    });
  }

  watch(callback: QuerySnapshotCallback, query?: QueryPort): UnsubscribeFn {
    return this.unwrapQuery(query).onSnapshot((snap: adminFirestore.QuerySnapshot) => {
      callback(snap.docs.map(wrapAdminSnapshot));
    });
  }

  watchOne(id: ID, callback: DocumentSnapshotCallback): UnsubscribeFn {
    return this.getCollection()
      .doc(id)
      .onSnapshot((snap: AdminDocSnap) => {
        callback(snap.exists ? wrapAdminSnapshot(snap) : null);
      });
  }
}
