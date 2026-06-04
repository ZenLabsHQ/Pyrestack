import {
  createUserWithEmailAndPassword,
  FacebookAuthProvider,
  GithubAuthProvider,
  getAuth,
  getIdToken,
  getIdTokenResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import type { FirebaseApp } from 'firebase/app';
import type { AuthPort, AuthUser, AuthStateCallback, AuthUnsubscribeFn } from '@vue-firebase-express/shared';

function toAuthUser(user: {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
}): AuthUser {
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    emailVerified: user.emailVerified,
  };
}

export class FirebaseAuthAdapter implements AuthPort {
  private app: FirebaseApp;

  constructor(app: FirebaseApp) {
    this.app = app;
  }

  private auth() {
    return getAuth(this.app);
  }

  async signIn(email: string, password: string): Promise<AuthUser> {
    const cred = await signInWithEmailAndPassword(this.auth(), email, password);
    return toAuthUser(cred.user);
  }

  async signOut(): Promise<void> {
    await signOut(this.auth());
  }

  async signUp(email: string, password: string): Promise<AuthUser> {
    const cred = await createUserWithEmailAndPassword(this.auth(), email, password);
    return toAuthUser(cred.user);
  }

  async signInWithGoogle(): Promise<AuthUser> {
    const cred = await signInWithPopup(this.auth(), new GoogleAuthProvider());
    return toAuthUser(cred.user);
  }

  async signInWithGitHub(): Promise<AuthUser> {
    const cred = await signInWithPopup(this.auth(), new GithubAuthProvider());
    return toAuthUser(cred.user);
  }

  async signInWithFacebook(): Promise<AuthUser> {
    const provider = new FacebookAuthProvider();
    provider.addScope('email');
    const cred = await signInWithPopup(this.auth(), provider);
    return toAuthUser(cred.user);
  }

  onAuthStateChanged(callback: AuthStateCallback): AuthUnsubscribeFn {
    return onAuthStateChanged(this.auth(), (user) => {
      callback(user ? toAuthUser(user) : null);
    });
  }

  getCurrentUser(): AuthUser | null {
    const user = this.auth().currentUser;
    return user ? toAuthUser(user) : null;
  }

  async getIdToken(forceRefresh = false): Promise<string | null> {
    const user = this.auth().currentUser;
    if (!user) return null;
    return getIdToken(user, forceRefresh);
  }

  async getIdTokenResult(): Promise<{ claims: Record<string, unknown> } | null> {
    const user = this.auth().currentUser;
    if (!user) return null;
    const result = await getIdTokenResult(user);
    return { claims: result.claims as Record<string, unknown> };
  }
}
