// Pattern source: training-portal/packages/user/src/router/index.ts
import { createRouter, createWebHistory, type NavigationGuardNext, type RouteLocationNormalized } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

/**
 * Auth guard — redirects to /signin if user is not authenticated.
 * Success condition: authUser is set in auth store.
 * Pattern source: training-portal/packages/user/src/router/index.ts (beforeEach)
 */
async function useAuthGuard(
  to: RouteLocationNormalized,
  _from: RouteLocationNormalized,
  next: NavigationGuardNext
): Promise<void> {
  if (to.meta.authRequired === false || to.meta.isSignInPage) {
    next();
    return;
  }

  const authStore = useAuthStore();

  if (!authStore.authUser) {
    next({ name: 'signin' });
    return;
  }

  next();
}

/**
 * Profile guard — redirects to /onboarding if user profile is incomplete.
 * Success condition: user.displayName is set.
 * Pattern source: training-portal/packages/user/src/router/index.ts (beforeEach)
 */
async function useProfileGuard(
  to: RouteLocationNormalized,
  _from: RouteLocationNormalized,
  next: NavigationGuardNext
): Promise<void> {
  if (to.meta.isSignInPage || to.name === 'onboarding') {
    next();
    return;
  }

  const authStore = useAuthStore();

  if (authStore.authUser && !authStore.user?.displayName) {
    const user = await authStore.loadUser();
    if (!user?.displayName) {
      next({ name: 'onboarding' });
      return;
    }
  }

  next();
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/signin',
      name: 'signin',
      component: () => import('../views/SignInView.vue'),
      meta: { isSignInPage: true, authRequired: false },
    },
    {
      path: '/onboarding',
      name: 'onboarding',
      component: () => import('../views/OnboardingView.vue'),
      meta: { authRequired: true },
    },
    {
      path: '/',
      redirect: { name: 'dashboard' },
    },
    {
      path: '/dashboard',
      name: 'dashboard',
      component: () => import('../views/DashboardView.vue'),
      meta: { authRequired: true },
    },
  ],
});

// Guard chain: auth → profile → route
// Add new guards here, in order of evaluation.
router.beforeEach(async (to, from, next) => {
  await useAuthGuard(to, from, next);
});

router.beforeEach(async (to, from, next) => {
  await useProfileGuard(to, from, next);
});

export default router;
