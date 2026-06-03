<template>
  <v-container class="fill-height" fluid>
    <v-row align="center" justify="center">
      <v-col cols="12" sm="8" md="6" class="text-center">
        <h1 class="text-h2 font-weight-bold mb-4">404</h1>
        <p class="text-h5 mb-8">Page Not Found</p>
        <v-btn color="primary" size="large" @click="router.push('/')">Go Home</v-btn>
      </v-col>
    </v-row>
  </v-container>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router';

const router = useRouter();
</script>
