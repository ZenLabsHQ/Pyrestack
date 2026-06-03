// Pattern source: training-portal/packages/shared/src/models/models.ts

export type ID = string;

/** Partial update type — all fields optional and nullable. */
export type Optional<T> = { [K in keyof T]?: T[K] | null };

/** Base shape for all Firestore-persisted entities. */
export interface Model {
  id: ID;
  createdAt: Date;
  createdById: string;
  createdBy: { name: string; email: string; id: string };
  updatedAt: Date | null;
  updatedById: string;
  updatedBy: { name: string; email: string; id: string };
  isDeleted: boolean;
  deletedAt: Date | null;
  deletedById: string;
  deletedBy: { name: string; email: string; id: string };
}
