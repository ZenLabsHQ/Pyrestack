<template>
  <v-container class="fill-height" fluid>
    <v-row align="center" justify="center">
      <v-col cols="12" sm="8" md="5" lg="4">
        <v-card rounded="lg" elevation="2">
          <v-card-title class="text-h5 pt-6 px-6">
            {{ isRegister ? 'Create Account' : 'Sign In' }}
          </v-card-title>

          <v-card-text class="px-6 pb-0">
            <v-form @submit.prevent="submit">
              <v-text-field
                v-model="email"
                label="Email"
                type="email"
                variant="outlined"
                autocomplete="email"
                required
                class="mb-2"
              />
              <v-text-field
                v-model="password"
                label="Password"
                type="password"
                variant="outlined"
                autocomplete="current-password"
                required
                class="mb-2"
              />
              <v-alert v-if="error" type="error" variant="tonal" class="mb-4" density="compact">
                {{ error }}
              </v-alert>
              <v-btn type="submit" color="primary" block size="large" :loading="loading">
                {{ isRegister ? 'Create Account' : 'Sign In' }}
              </v-btn>
            </v-form>

            <v-divider class="my-4">
              <span class="text-medium-emphasis text-body-2">or</span>
            </v-divider>

            <div class="d-flex flex-column gap-2">
              <v-btn variant="outlined" block size="large" :loading="loading" @click="signInWithGoogleHandler">
                Sign in with Google
              </v-btn>
              <v-btn variant="outlined" block size="large" :loading="loading" @click="signInWithGitHubHandler">
                Sign in with GitHub
              </v-btn>
              <v-btn variant="outlined" block size="large" :loading="loading" @click="signInWithFacebookHandler">
                Sign in with Facebook
              </v-btn>
            </div>
          </v-card-text>

          <v-card-actions class="px-6 pb-6">
            <v-btn variant="text" size="small" @click="isRegister = !isRegister; error = ''">
              {{ isRegister ? 'Already have an account? Sign in' : "Don't have an account? Register" }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  GithubAuthProvider,
  FacebookAuthProvider,
  type AuthProvider,
} from 'firebase/auth';
import { useRouter } from 'vue-router';

const router = useRouter();
const email = ref('');
const password = ref('');
const error = ref('');
const loading = ref(false);
const isRegister = ref(false);

async function oauthSignIn(provider: AuthProvider) {
  error.value = '';
  loading.value = true;
  try {
    await signInWithPopup(getAuth(), provider);
    await router.push('/');
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : 'Sign-in failed';
  } finally {
    loading.value = false;
  }
}

const signInWithGoogleHandler = () => oauthSignIn(new GoogleAuthProvider());
const signInWithGitHubHandler = () => oauthSignIn(new GithubAuthProvider());
const signInWithFacebookHandler = () => {
  const p = new FacebookAuthProvider();
  p.addScope('email');
  return oauthSignIn(p);
};

async function submit() {
  error.value = '';
  loading.value = true;
  try {
    const auth = getAuth();
    if (isRegister.value) {
      await createUserWithEmailAndPassword(auth, email.value, password.value);
    } else {
      await signInWithEmailAndPassword(auth, email.value, password.value);
    }
    await router.push('/');
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : 'Authentication failed';
  } finally {
    loading.value = false;
  }
}
</script>
