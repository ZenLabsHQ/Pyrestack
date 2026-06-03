// Pattern source: training-portal/packages/shared/src/providers/client-provider.ts
import type { ID } from '../models/models';

export interface DocumentSnapshot {
  readonly id: string;
  readonly exists: boolean;
  data(): Record<string, unknown> | undefined;
}

/** Opaque query handle. Only adapters create/unwrap this. */
export interface QueryPort {
  readonly _query: unknown;
}

export type WhereOperator =
  | '=='
  | '!='
  | '>'
  | '>='
  | '<'
  | '<='
  | 'in'
  | 'not-in'
  | 'array-contains'
  | 'array-contains-any';
export type OrderDirection = 'asc' | 'desc';
export type UnsubscribeFn = () => void;
export type SetOptions = { merge?: boolean };
export type QuerySnapshotCallback = (snapshots: DocumentSnapshot[]) => void;
export type DocumentSnapshotCallback = (snapshot: DocumentSnapshot | null) => void;

export interface CurrentUserPort {
  uid: string;
  email: string | null;
  displayName: string | null;
}

/**
 * Fluent query builder. Adapters return concrete implementations from DatabaseProviderPort.query().
 * Pattern source: training-portal/packages/shared/src/providers/query-builders/query-builder.ts
 */
export interface QueryBuilderPort {
  where(field: string, op: WhereOperator, value: unknown): QueryBuilderPort;
  orderBy(field: string, direction: OrderDirection): QueryBuilderPort;
  limit(count: number): QueryBuilderPort;
  startAfter(value: unknown): QueryBuilderPort;
  endBefore(value: unknown): QueryBuilderPort;
  build(): Promise<QueryPort>;
}

/**
 * The main database port. Implement for any backend SDK.
 * Adapters: BrowserClientProvider (Firebase JS SDK), AdminClientProvider (firebase-admin).
 * Pattern source: training-portal/packages/shared/src/providers/client-provider.ts
 */
export interface DatabaseProviderPort {
  setCollectionName(name: string): void;
  /** Set parent document path for sub-collection access (e.g., "users/abc123"). */
  setParentPath(parentPath: string): void;
  newId(): string;
  get(id: ID): Promise<DocumentSnapshot>;
  set(id: ID, data: Record<string, unknown>, options?: SetOptions): Promise<void>;
  update(id: ID, data: Record<string, unknown>): Promise<void>;
  add(data: Record<string, unknown>): Promise<string>;
  deleteDoc(id: ID): Promise<void>;
  list(query?: QueryPort): Promise<DocumentSnapshot[]>;
  count(query?: QueryPort): Promise<number>;
  /** Returns an SDK-specific increment sentinel for atomic field increments. */
  incrementValue(value: number): unknown;
  appendArray(id: ID, field: string, value: unknown): Promise<void>;
  removeArray(id: ID, field: string, value: unknown): Promise<void>;
  getCurrentUser(): Promise<CurrentUserPort | null>;
  getCurrentUserId(): Promise<string | null>;
  query(): QueryBuilderPort;
  /** Return a new independent provider instance (each Database subclass calls this to own its collection config). */
  copy(): DatabaseProviderPort;
  watch(callback: QuerySnapshotCallback, query?: QueryPort): UnsubscribeFn;
  watchOne(id: ID, callback: DocumentSnapshotCallback): UnsubscribeFn;
}
