<template>
  <v-container class="py-8">
    <v-row>
      <!-- User card -->
      <v-col cols="12">
        <v-card rounded="lg" elevation="1" class="pa-6">
          <v-card-title class="text-h4 mb-2">Dashboard</v-card-title>
          <v-card-subtitle>
            Welcome back, <strong>{{ authStore.user?.displayName ?? authStore.authUser?.uid }}</strong>
          </v-card-subtitle>
          <v-card-text>
            <v-chip color="primary" variant="tonal" prepend-icon="mdi-account">
              {{ authStore.user?.email }}
            </v-chip>
          </v-card-text>
          <v-card-actions>
            <v-btn variant="outlined" color="error" prepend-icon="mdi-logout" @click="signOut">
              Sign Out
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-col>

      <!-- Callable demo -->
      <v-col cols="12">
        <v-card rounded="lg" elevation="1" class="pa-6">
          <v-card-title class="text-h6 mb-1">Callable Demo</v-card-title>
          <v-card-subtitle class="mb-4">
            Live test of backend functions from the frontend
          </v-card-subtitle>

          <v-card-text>
            <v-row>
              <!-- ping -->
              <v-col cols="12" md="6">
                <div class="text-subtitle-2 mb-2">ping <span class="text-medium-emphasis">(public)</span></div>
                <v-btn
                  color="primary"
                  variant="tonal"
                  prepend-icon="mdi-access-point"
                  :loading="pingLoading"
                  @click="callPing"
                >
                  Call ping
                </v-btn>
                <v-sheet
                  v-if="pingResult"
                  rounded="lg"
                  color="surface-variant"
                  class="pa-3 mt-3 text-body-2"
                >
                  <pre>{{ JSON.stringify(pingResult, null, 2) }}</pre>
                </v-sheet>
                <v-alert
                  v-if="pingError"
                  type="error"
                  variant="tonal"
                  density="compact"
                  class="mt-3"
                >
                  {{ pingError }}
                </v-alert>
              </v-col>

              <!-- getProfile -->
              <v-col cols="12" md="6">
                <div class="text-subtitle-2 mb-2">getProfile <span class="text-medium-emphasis">(auth required)</span></div>
                <v-btn
                  color="secondary"
                  variant="tonal"
                  prepend-icon="mdi-account-circle"
                  :loading="profileLoading"
                  @click="callGetProfile"
                >
                  Call getProfile
                </v-btn>
                <v-sheet
                  v-if="profileResult"
                  rounded="lg"
                  color="surface-variant"
                  class="pa-3 mt-3 text-body-2"
                >
                  <pre>{{ JSON.stringify(profileResult, null, 2) }}</pre>
                </v-sheet>
                <v-alert
                  v-if="profileError"
                  type="error"
                  variant="tonal"
                  density="compact"
                  class="mt-3"
                >
                  {{ profileError }}
                </v-alert>
              </v-col>
            </v-row>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { getAuth, signOut as firebaseSignOut } from 'firebase/auth';
import { useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { ping, getProfile } from '@/helpers/api';

const authStore = useAuthStore();
const router = useRouter();

// ping
const pingLoading = ref(false);
const pingResult = ref<{ pong: boolean; timestamp: string } | null>(null);
const pingError = ref<string | null>(null);

async function callPing() {
  pingLoading.value = true;
  pingResult.value = null;
  pingError.value = null;
  try {
    pingResult.value = await ping();
  } catch (e) {
    pingError.value = e instanceof Error ? e.message : 'Unknown error';
  } finally {
    pingLoading.value = false;
  }
}

// getProfile
const profileLoading = ref(false);
const profileResult = ref<object | null>(null);
const profileError = ref<string | null>(null);

async function callGetProfile() {
  profileLoading.value = true;
  profileResult.value = null;
  profileError.value = null;
  try {
    profileResult.value = await getProfile();
  } catch (e) {
    profileError.value = e instanceof Error ? e.message : 'Unknown error';
  } finally {
    profileLoading.value = false;
  }
}

async function signOut() {
  await firebaseSignOut(getAuth());
  await router.push('/signin');
}
</script>
