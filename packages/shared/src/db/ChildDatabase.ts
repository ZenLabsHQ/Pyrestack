import type { Model } from '../models/models';
import { BaseDatabase } from './BaseDatabase';
import type { DatabaseOptions } from './BaseDatabase';

export interface ChildDatabaseOptions<R> extends DatabaseOptions {
  parentId: string;
  parentDb: R;
}

/**
 * Base for sub-collection database classes.
 *
 * Usage:
 *   class CommentDatabase extends ChildDatabase<Comment, PostDatabase> {
 *     collectionName() { return 'comments'; }
 *   }
 *
 *   const db = new CommentDatabase({
 *     provider: getClientProvider(),
 *     parentId: 'post-abc',
 *     parentDb: new PostDatabase({ provider: getClientProvider() }),
 *   });
 *   // Firestore path: posts/post-abc/comments
 */
export abstract class ChildDatabase<T extends Model, R extends BaseDatabase<Model>> extends BaseDatabase<T> {
  protected parentId: string;
  protected parentDb: R;

  constructor(options: ChildDatabaseOptions<R>) {
    super(options);
    this.parentId = options.parentId;
    this.parentDb = options.parentDb;
    // Set parent path after super() so we write to this instance's copied provider
    this.provider.setParentPath(`${options.parentDb.collectionName()}/${options.parentId}`);
  }

  getParentDb(): R {
    return this.parentDb;
  }
}
