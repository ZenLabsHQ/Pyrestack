import {
  deleteObject,
  getDownloadURL,
  getStorage,
  ref,
  uploadBytes,
  uploadBytesResumable,
  type FirebaseApp,
} from 'firebase/storage';
import type { StoragePort, UploadTask, UploadOptions } from '@vue-firebase-express/shared';

export class FirebaseStorageAdapter implements StoragePort {
  private app: FirebaseApp;

  constructor(app: FirebaseApp) {
    this.app = app;
  }

  async upload(
    path: string,
    file: File | Blob | ArrayBuffer,
    metadata?: Record<string, string>,
  ): Promise<string> {
    const storageRef = ref(getStorage(this.app), path);
    await uploadBytes(storageRef, file as Blob, metadata ? { customMetadata: metadata } : undefined);
    return getDownloadURL(storageRef);
  }

  /**
   * Resumable upload with pause/resume/cancel and progress callbacks.
   * Firebase SDK handles chunking automatically — use this for files > ~5 MB.
   *
   * Example:
   *   const task = storage.uploadResumable('avatars/user.jpg', file, {
   *     onProgress: ({ bytesTransferred, totalBytes }) =>
   *       console.log(`${Math.round(bytesTransferred / totalBytes * 100)}%`),
   *   });
   *   task.pause();   // pause mid-upload
   *   task.resume();  // continue
   *   task.cancel();  // abort
   *   const url = await task.result;
   */
  uploadResumable(path: string, file: File | Blob, options?: UploadOptions): UploadTask {
    const storageRef = ref(getStorage(this.app), path);
    const task = uploadBytesResumable(
      storageRef,
      file,
      options?.metadata ? { customMetadata: options.metadata } : undefined,
    );

    if (options?.onProgress) {
      const cb = options.onProgress;
      task.on('state_changed', (snapshot) => {
        cb({
          bytesTransferred: snapshot.bytesTransferred,
          totalBytes: snapshot.totalBytes,
          state: snapshot.state as 'running' | 'paused' | 'success' | 'error' | 'canceled',
        });
      });
    }

    return {
      pause: () => task.pause(),
      resume: () => task.resume(),
      cancel: () => task.cancel(),
      result: task.then(() => getDownloadURL(storageRef)),
    };
  }

  async getDownloadUrl(path: string): Promise<string> {
    return getDownloadURL(ref(getStorage(this.app), path));
  }

  async delete(path: string): Promise<void> {
    await deleteObject(ref(getStorage(this.app), path));
  }
}
