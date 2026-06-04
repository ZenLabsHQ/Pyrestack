// Bootstrap order: Firebase init → Pinia → Auth sync → Router → Sentry → UIPlugin → mount
import './helpers/firebase'; // Initialize Firebase (and emulators) before anything else

import { createApp } from 'vue';
import { createPinia } from 'pinia';
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate';
import { getAuth, onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';

import App from './App.vue';
import router from './router';
import { setupAdapters } from './bootstrap/setupAdapters';
import { useAuthStore } from './stores/auth';
import { initSentry } from './sentry';
import type { AuthUser } from '@shared/ports/Auth.port';

function toAuthUser(u: FirebaseUser): AuthUser {
  return { uid: u.uid, email: u.email, displayName: u.displayName, emailVerified: u.emailVerified };
}

async function bootstrap() {
  const app = createApp(App);

  // 1. Sentry — patched in before any plugin so it catches setup errors too.
  //    No-op when VITE_SENTRY_DSN is empty (local dev / CI).
  initSentry(app, router);

  // 2. Pinia (with persistence) — must be first so stores work in router guards
  app.use(createPinia().use(piniaPluginPersistedstate));

  // 3. Resolve initial Firebase Auth state before router runs its first guard.
  //    Without this, the auth guard fires before Firebase knows who is logged in
  //    and redirects every user to /signin on a hard refresh.
  const auth = getAuth();
  const authStore = useAuthStore();

  await new Promise<void>((resolve) => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      unsub();
      if (firebaseUser) authStore.setAuthUser(toAuthUser(firebaseUser));
      else authStore.clear();
      resolve();
    });
  });

  // Keep auth store in sync for subsequent sign-in / sign-out events
  onAuthStateChanged(auth, (firebaseUser) => {
    if (firebaseUser) authStore.setAuthUser(toAuthUser(firebaseUser));
    else authStore.clear();
  });

  // 4. Router — guards use the now-resolved auth store
  app.use(router);

  // 5. UI Framework — chosen at build time via VITE_UI env var
  const { uiPlugin } = await setupAdapters();
  app.use(uiPlugin);

  // 6. Mount
  app.mount('#app');
}

void bootstrap();
