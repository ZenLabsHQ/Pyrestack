<template>
  <v-app>
    <router-view />
    <v-snackbar
      v-for="toast in notificationStore.toasts"
      :key="toast.id"
      :model-value="true"
      :color="toast.type"
      :timeout="toast.timeout ?? 4000"
      location="bottom right"
      @update:model-value="notificationStore.dismiss(toast.id)"
    >
      {{ toast.message }}
      <template #actions>
        <v-btn variant="text" icon="mdi-close" @click="notificationStore.dismiss(toast.id)" />
      </template>
    </v-snackbar>
  </v-app>
</template>

<script setup lang="ts">
import { useNotificationStore } from '@/stores/notification';
const notificationStore = useNotificationStore();
</script>
