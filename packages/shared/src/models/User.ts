import type { Model } from './models';

export interface User extends Model {
  email: string;
  displayName: string;
  photoUrl: string | null;
  locale: string;
  timezone: string | null;
  role: 'user' | 'admin';
}
