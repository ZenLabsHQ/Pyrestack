<template>
  <v-container class="py-8">
    <v-row>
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
    </v-row>
  </v-container>
</template>

<script setup lang="ts">
import { getAuth, signOut as firebaseSignOut } from 'firebase/auth';
import { useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

const authStore = useAuthStore();
const router = useRouter();

async function signOut() {
  await firebaseSignOut(getAuth());
  await router.push('/signin');
}
</script>
