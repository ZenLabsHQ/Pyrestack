// Pattern source: training-portal/packages/user/src/helpers/db/user.ts
import type { Optional } from '@shared/models/models';
import type { User } from '@shared/models/User';

export async function getUser(id: string): Promise<User | null> {
  const { getClientProvider } = await import('./index');
  const { UserDatabase } = await import('@shared/db/UserDatabase');
  return new UserDatabase({ provider: getClientProvider() }).get(id);
}

export async function updateUser(id: string, data: Optional<User>): Promise<void> {
  const { getClientProvider } = await import('./index');
  const { UserDatabase } = await import('@shared/db/UserDatabase');
  return new UserDatabase({ provider: getClientProvider() }).update(id, data);
}
