import {
  deleteObject,
  getDownloadURL,
  getStorage,
  ref,
  uploadBytes,
  type FirebaseApp,
} from 'firebase/storage';
import type { StoragePort } from '@vue-firebase-express/shared';

export class FirebaseStorageAdapter implements StoragePort {
  private app: FirebaseApp;

  constructor(app: FirebaseApp) {
    this.app = app;
  }

  async upload(
    path: string,
    file: File | Blob | ArrayBuffer,
    metadata?: Record<string, string>
  ): Promise<string> {
    const storageRef = ref(getStorage(this.app), path);
    const uploadMetadata = metadata ? { customMetadata: metadata } : undefined;
    await uploadBytes(storageRef, file as Blob, uploadMetadata);
    return getDownloadURL(storageRef);
  }

  async getDownloadUrl(path: string): Promise<string> {
    return getDownloadURL(ref(getStorage(this.app), path));
  }

  async delete(path: string): Promise<void> {
    await deleteObject(ref(getStorage(this.app), path));
  }
}
