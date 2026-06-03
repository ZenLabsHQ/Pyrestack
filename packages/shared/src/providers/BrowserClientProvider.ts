// Pattern source: training-portal/packages/shared/src/providers/browser-client-provider.ts
import type { FirebaseApp } from 'firebase/app';
import { getApps, initializeApp } from 'firebase/app';
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc as fsDeleteDoc,
  doc,
  endBefore,
  getDoc,
  getDocs,
  getFirestore,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query as fsQuery,
  setDoc,
  startAfter,
  updateDoc,
  where,
  type CollectionReference,
  type Firestore,
  type Query,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { getAuth, onAuthStateChanged } from 'firebase/auth';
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

function wrapSnapshot(
  snap: { id: string; exists(): boolean; data(): Record<string, unknown> | undefined } | QueryDocumentSnapshot
): DocumentSnapshot {
  return {
    id: snap.id,
    get exists() {
      return snap.exists();
    },
    data: () => snap.data() as Record<string, unknown> | undefined,
  };
}

class BrowserQueryBuilder implements QueryBuilderPort {
  private ref: Query | CollectionReference;

  constructor(ref: Query | CollectionReference) {
    this.ref = ref;
  }

  where(field: string, op: WhereOperator, value: unknown): QueryBuilderPort {
    this.ref = fsQuery(this.ref, where(field, op as Parameters<typeof where>[1], value));
    return this;
  }

  orderBy(field: string, direction: OrderDirection): QueryBuilderPort {
    this.ref = fsQuery(this.ref, orderBy(field, direction));
    return this;
  }

  limit(count: number): QueryBuilderPort {
    this.ref = fsQuery(this.ref, limit(count));
    return this;
  }

  startAfter(value: unknown): QueryBuilderPort {
    this.ref = fsQuery(this.ref, startAfter(value));
    return this;
  }

  endBefore(value: unknown): QueryBuilderPort {
    this.ref = fsQuery(this.ref, endBefore(value));
    return this;
  }

  async build(): Promise<QueryPort> {
    return { _query: this.ref };
  }
}

export interface BrowserClientProviderOptions {
  app?: FirebaseApp;
  db?: Firestore;
  collectionName?: string;
  parentPath?: string;
}

export class BrowserClientProvider implements DatabaseProviderPort {
  private collectionName_: string;
  private parentPath_: string;
  private db_: Firestore;
  private app_: FirebaseApp | undefined;

  constructor(options: BrowserClientProviderOptions = {}) {
    this.app_ = options.app;
    if (options.app && getApps().length === 0) {
      initializeApp((options.app as FirebaseApp & { options: object }).options);
    }
    this.db_ = options.db ?? (this.app_ ? getFirestore(this.app_) : getFirestore());
    this.collectionName_ = options.collectionName ?? '';
    this.parentPath_ = options.parentPath ?? '';
  }

  setCollectionName(name: string): void {
    this.collectionName_ = name;
  }

  setParentPath(parentPath: string): void {
    this.parentPath_ = parentPath;
  }

  newId(): string {
    return doc(this.getCollection()).id;
  }

  private getCollection(): CollectionReference {
    if (!this.collectionName_) throw new Error('[BrowserClientProvider] collectionName not set');
    if (this.parentPath_) {
      return collection(this.db_, this.parentPath_, this.collectionName_);
    }
    return collection(this.db_, this.collectionName_);
  }

  private unwrapQuery(q?: QueryPort): Query | CollectionReference {
    if (!q) return this.getCollection();
    return q._query as Query | CollectionReference;
  }

  async get(id: ID): Promise<DocumentSnapshot> {
    const snap = await getDoc(doc(this.getCollection(), id));
    return wrapSnapshot(snap);
  }

  async set(id: ID, data: Record<string, unknown>, options?: SetOptions): Promise<void> {
    await setDoc(doc(this.getCollection(), id), data, options ?? {});
  }

  async update(id: ID, data: Record<string, unknown>): Promise<void> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await updateDoc(doc(this.getCollection(), id), data as any);
  }

  async add(data: Record<string, unknown>): Promise<string> {
    const ref = await addDoc(this.getCollection(), data);
    return ref.id;
  }

  async deleteDoc(id: ID): Promise<void> {
    await fsDeleteDoc(doc(this.getCollection(), id));
  }

  async list(query?: QueryPort): Promise<DocumentSnapshot[]> {
    const snap = await getDocs(this.unwrapQuery(query));
    return snap.docs.map(wrapSnapshot);
  }

  async count(query?: QueryPort): Promise<number> {
    const snap = await getDocs(this.unwrapQuery(query));
    return snap.size;
  }

  incrementValue(value: number): unknown {
    return increment(value);
  }

  async appendArray(id: ID, field: string, value: unknown): Promise<void> {
    await updateDoc(doc(this.getCollection(), id), { [field]: arrayUnion(value) });
  }

  async removeArray(id: ID, field: string, value: unknown): Promise<void> {
    await updateDoc(doc(this.getCollection(), id), { [field]: arrayRemove(value) });
  }

  async getCurrentUser(): Promise<CurrentUserPort | null> {
    const auth = getAuth(this.app_);
    if (auth.currentUser) {
      return {
        uid: auth.currentUser.uid,
        email: auth.currentUser.email,
        displayName: auth.currentUser.displayName,
      };
    }
    return new Promise((resolve) => {
      const unsub = onAuthStateChanged(auth, (user) => {
        unsub();
        if (user) {
          resolve({ uid: user.uid, email: user.email, displayName: user.displayName });
        } else {
          resolve(null);
        }
      });
    });
  }

  async getCurrentUserId(): Promise<string | null> {
    const user = await this.getCurrentUser();
    return user?.uid ?? null;
  }

  query(): QueryBuilderPort {
    return new BrowserQueryBuilder(this.getCollection());
  }

  copy(): DatabaseProviderPort {
    return new BrowserClientProvider({
      app: this.app_,
      db: this.db_,
      collectionName: this.collectionName_,
      parentPath: this.parentPath_,
    });
  }

  watch(callback: QuerySnapshotCallback, query?: QueryPort): UnsubscribeFn {
    return onSnapshot(this.unwrapQuery(query), (snap) => {
      callback(snap.docs.map(wrapSnapshot));
    });
  }

  watchOne(id: ID, callback: DocumentSnapshotCallback): UnsubscribeFn {
    return onSnapshot(doc(this.getCollection(), id), (snap) => {
      callback(snap.exists() ? wrapSnapshot(snap) : null);
    });
  }
}
