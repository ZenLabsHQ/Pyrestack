# Auth Guide

## How it works

Firebase Auth is the only auth system in this boilerplate. The ports-and-adapters pattern wraps it so the rest of the app never imports Firebase directly for auth.

```
┌─────────────────────────────────────────────┐
│             AuthPort (shared/src/ports/)     │
│  signIn · signUp · signOut                  │
│  signInWithGoogle · signInWithGitHub · ...  │
│  getIdToken · getIdTokenResult              │
└────────────────────┬────────────────────────┘
                     │ implemented by
          ┌──────────▼──────────┐
          │  FirebaseAuthAdapter │  packages/adapters/auth/
          └──────────────────────┘
```

The auth store (`packages/app/src/stores/auth.ts`) holds two separate layers:

| Field       | Type        | What it is                                     |
|-------------|-------------|------------------------------------------------|
| `authUser`  | `AuthUser`  | Firebase credential (uid, email, emailVerified) |
| `user`      | `User`      | Firestore document fetched after sign-in        |
| `claims`    | `object`    | Custom claims from the Firebase ID token        |

---

## Adding an OAuth provider

All OAuth providers follow the same three-step pattern. Facebook and GitHub are already implemented as examples.

**Step 1 — add the method to `AuthPort`** (`packages/shared/src/ports/Auth.port.ts`):

```ts
signInWithFacebook(): Promise<AuthUser>;
```

**Step 2 — implement in `FirebaseAuthAdapter`** (`packages/adapters/auth/FirebaseAuthAdapter.ts`):

```ts
import { FacebookAuthProvider, signInWithPopup } from 'firebase/auth';

async signInWithFacebook(): Promise<AuthUser> {
  const provider = new FacebookAuthProvider();
  provider.addScope('email'); // optional: request extra OAuth scopes
  const cred = await signInWithPopup(this.auth(), provider);
  return toAuthUser(cred.user);
}
```

Firebase built-in provider classes:

| Provider  | Class                  | Notes                                      |
|-----------|------------------------|--------------------------------------------|
| Google    | `GoogleAuthProvider`   | Already wired up                           |
| GitHub    | `GithubAuthProvider`   | Already wired up                           |
| Facebook  | `FacebookAuthProvider` | Already wired up — requires FB App ID      |
| Apple     | `OAuthProvider('apple.com')` | Also needs Sign in with Apple entitlement |
| Microsoft | `OAuthProvider('microsoft.com')` |                                  |
| Twitter/X | `TwitterAuthProvider`  |                                            |

**Step 3 — add a button in your view** (`src/views/SignInView.vue`):

```ts
// The shared oauthSignIn() handles loading/error state for all providers
const signInWithFacebookHandler = () => {
  const p = new FacebookAuthProvider();
  p.addScope('email');
  return oauthSignIn(p);
};
```

**Step 4 — enable in Firebase Console**: Authentication → Sign-in method → enable the provider → paste credentials.

> **Emulator note**: Google OAuth works in the emulator via a mock popup. Facebook, GitHub, and Apple hit the real OAuth server — test those against your real Firebase project with `VITE_AUTH_EMULATE` unset.

---

## Custom claims

Claims are arbitrary key-value pairs attached to the Firebase ID token. Set them server-side; read them client-side.

### Setting claims (backend)

```ts
// packages/functions/src/index.ts
adapter.registerCallable('setRole', (data: { userId: string; role: 'admin' | 'user' }, ctx) =>
  withAuth(ctx, async () => {
    requireAdmin(ctx); // only an existing admin can promote others
    await admin.auth().setCustomUserClaims(data.userId, { role: data.role });
    return { ok: true };
  }),
);
```

Claims are **not active until the user's token is refreshed**. After `setRole` returns, force a refresh:

```ts
// client — call this after the server responds
await getAuth().currentUser?.getIdToken(/* forceRefresh */ true);
```

### Reading claims (frontend)

`getIdTokenResult()` already exists on `FirebaseAuthAdapter`. Load them into the store after sign-in:

```ts
// main.ts or in the onAuthStateChanged handler
const result = await new FirebaseAuthAdapter(firebaseApp).getIdTokenResult();
if (result) authStore.setClaims(result.claims);
```

Then access anywhere:

```ts
const authStore = useAuthStore();
const isAdmin = authStore.claims.role === 'admin';
```

### Guarding backend callables by claim

```ts
// Existing helper — checks ctx.auth?.token.admin === true
requireAdmin(ctx);

// For custom roles, add a helper in packages/shared/src/helpers/backend.ts:
export function requireRole(ctx: CallableContext, role: string) {
  if (ctx.auth?.token.role !== role) throw new ApiError(403, 'Forbidden');
}

// Usage:
adapter.registerCallable('publishPost', (data, ctx) =>
  withAuth(ctx, async (uid) => {
    requireRole(ctx, 'editor');
    // ...
  }),
);
```

---

## Sign-up flow

After any sign-in (email/password or OAuth), the user lands on `/onboarding` if no Firestore document exists yet. `OnboardingView.vue` creates the document and calls `authStore.setUser(saved)`. The router guard in `src/router/index.ts` drives this logic.

To extend the onboarding form (e.g. collect a username), add fields to `OnboardingView.vue` and to the `UserDatabase.create()` call there.
