// Pattern source: training-portal/packages/user/src/stores/auth.ts
import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { AuthUser } from '@shared/ports/Auth.port';
import type { User } from '@shared/models/User';

/**
 * Auth store — holds Firebase Auth credential + Firestore user document.
 * Uses manual ref() instead of defineCacheStore because auth state has two
 * distinct layers (credential vs DB record) with different load triggers.
 */
export const useAuthStore = defineStore(
  'auth',
  () => {
    const authUser = ref<AuthUser | null>(null);
    const user = ref<User | null>(null);
    const claims = ref<Record<string, unknown>>({});
    const loading = ref(false);

    function setAuthUser(u: AuthUser | null) {
      authUser.value = u;
    }

    function setUser(u: User | null) {
      user.value = u;
    }

    function setClaims(c: Record<string, unknown>) {
      claims.value = c;
    }

    async function loadUser(): Promise<User | null> {
      if (!authUser.value) return null;
      loading.value = true;
      try {
        const { getUser } = await import('../helpers/db/users');
        const loaded = await getUser(authUser.value.uid);
        user.value = loaded;
        return loaded;
      } finally {
        loading.value = false;
      }
    }

    function clear() {
      authUser.value = null;
      user.value = null;
      claims.value = {};
    }

    return { authUser, user, claims, loading, setAuthUser, setUser, setClaims, loadUser, clear };
  },
  {
    persist: {
      pick: ['user'],
    },
  }
);
