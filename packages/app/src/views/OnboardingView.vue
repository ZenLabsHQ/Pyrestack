<template>
  <v-container class="fill-height" fluid>
    <v-row align="center" justify="center">
      <v-col cols="12" sm="8" md="5" lg="4">
        <v-card rounded="lg" elevation="2">
          <v-card-title class="text-h5 pt-6 px-6">Complete Your Profile</v-card-title>
          <v-card-subtitle class="px-6">Tell us your name to finish setting up your account.</v-card-subtitle>

          <v-card-text class="px-6 pb-0 pt-4">
            <v-form @submit.prevent="submit">
              <v-text-field
                v-model="displayName"
                label="Display Name"
                variant="outlined"
                required
                class="mb-2"
              />
              <v-alert v-if="error" type="error" variant="tonal" class="mb-4" density="compact">
                {{ error }}
              </v-alert>
              <v-btn type="submit" color="primary" block size="large" :loading="loading">
                Continue
              </v-btn>
            </v-form>
          </v-card-text>

          <v-card-text class="px-6 pb-6" />
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

const router = useRouter();
const authStore = useAuthStore();
const displayName = ref('');
const error = ref('');
const loading = ref(false);

async function submit() {
  if (!authStore.authUser) return;
  error.value = '';
  loading.value = true;
  try {
    const { getClientProvider } = await import('@/helpers/db/index');
    const { UserDatabase } = await import('@shared/db/UserDatabase');
    const db = new UserDatabase({ provider: getClientProvider() });

    const saved = await db.create({
      id: authStore.authUser.uid,
      displayName: displayName.value,
      email: authStore.authUser.email ?? '',
      photoUrl: null,
      locale: navigator.language,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? null,
      role: 'user',
    });

    authStore.setUser(saved);
    await router.push('/dashboard');
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : 'Failed to save profile';
  } finally {
    loading.value = false;
  }
}
</script>
