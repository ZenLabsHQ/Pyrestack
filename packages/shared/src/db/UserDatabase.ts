// Pattern source: training-portal/packages/shared/src/db/user-database.ts
import type { User } from '../models/User';
import { BaseDatabase } from './BaseDatabase';
import type { DatabaseOptions } from './BaseDatabase';

/** Example entity database — extend BaseDatabase for any collection. */
export class UserDatabase extends BaseDatabase<User> {
  constructor(options: DatabaseOptions) {
    super(options);
  }

  collectionName(): string {
    return 'users';
  }

  async getByEmail(email: string): Promise<User | null> {
    const results = await this.list((qb) => qb.where('email', '==', email).limit(1));
    return results[0] ?? null;
  }

  async listActive(): Promise<User[]> {
    return this.list((qb) => qb.where('isDeleted', '==', false));
  }
}
