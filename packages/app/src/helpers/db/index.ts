// Pattern source: training-portal/packages/user/src/helpers/db/index.ts
import type { DatabaseProviderPort } from '@shared/ports/DatabaseProvider.port';
import { BrowserClientProvider } from '@shared/providers/BrowserClientProvider';
import { firebaseApp } from '../firebase';

export function getClientProvider(): DatabaseProviderPort {
  return new BrowserClientProvider({ app: firebaseApp });
}
