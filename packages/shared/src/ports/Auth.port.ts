export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
}

export type AuthStateCallback = (user: AuthUser | null) => void;
export type AuthUnsubscribeFn = () => void;

/** Auth port. Implement with Firebase Auth, Auth.js, Lucia, etc. */
export interface AuthPort {
  signIn(email: string, password: string): Promise<AuthUser>;
  signOut(): Promise<void>;
  signUp(email: string, password: string): Promise<AuthUser>;
  signInWithGoogle(): Promise<AuthUser>;
  signInWithGitHub(): Promise<AuthUser>;
  signInWithFacebook(): Promise<AuthUser>;
  onAuthStateChanged(callback: AuthStateCallback): AuthUnsubscribeFn;
  getCurrentUser(): AuthUser | null;
  getIdToken(forceRefresh?: boolean): Promise<string | null>;
  getIdTokenResult(): Promise<{ claims: Record<string, unknown> } | null>;
}
