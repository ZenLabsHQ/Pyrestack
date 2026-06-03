#!/usr/bin/env tsx
/**
 * vue-firebase-express — Package Scaffold
 *
 * Generates new packages inside the current project.
 * Run: yarn scaffold
 *
 * Frontend → creates packages/<name>/ (new Vue app: admin panel, coach portal, etc.)
 * Backend  → creates packages/<name>/ (new API codebase: cloud-functions, express, bun)
 */

import * as fs from 'fs';
import * as path from 'path';
import * as readline from 'readline';
import { execSync } from 'child_process';

// ─── Prompt helpers ───────────────────────────────────────────────────────────

function ask(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function choose<T extends string>(label: string, options: readonly T[]): Promise<T> {
  const display = options.map((o, i) => `  ${i + 1}. ${o}`).join('\n');
  while (true) {
    const answer = await ask(`${label}\n${display}\n> `);
    const idx = parseInt(answer) - 1;
    if (idx >= 0 && idx < options.length) return options[idx];
    console.log(`  Enter a number 1–${options.length}`);
  }
}

async function askPackageName(prompt: string): Promise<string> {
  while (true) {
    const name = await ask(prompt);
    if (/^[a-z][a-z0-9-]*$/.test(name)) return name;
    console.log('  Use lowercase letters, numbers, hyphens only (e.g. "admin", "reports")');
  }
}

// ─── Paths ────────────────────────────────────────────────────────────────────

const ROOT = path.join(__dirname, '..');
const PACKAGES = path.join(ROOT, 'packages');
const SHARED_SRC = path.join(PACKAGES, 'shared', 'src');

function write(filePath: string, content: string) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf-8');
}

function readJson<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
}

function writeJson(filePath: string, data: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf-8');
}

function toPascal(name: string): string {
  return name
    .split('-')
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join('');
}

function appendToIndex(filePath: string, exportLine: string) {
  const current = fs.readFileSync(filePath, 'utf-8');
  if (!current.includes(exportLine)) {
    fs.writeFileSync(filePath, current.trimEnd() + '\n' + exportLine + '\n', 'utf-8');
  }
}

function projectScope(): string {
  const pkg = readJson<{ name: string }>(path.join(ROOT, 'package.json'));
  return pkg.name;
}

function format(files: string[]) {
  try {
    const list = files.map((f) => `"${f}"`).join(' ');
    execSync(`npx prettier --write ${list}`, { cwd: ROOT, stdio: 'pipe' });
  } catch {
    // prettier may skip files it can't parse (e.g. .rules)
  }
}

// ─── Root config updaters ─────────────────────────────────────────────────────

interface RootPackageJson {
  name: string;
  workspaces: string[];
  scripts: Record<string, string>;
  devDependencies: Record<string, string>;
}

function addWorkspace(pkgPath: string) {
  const rootPkgFile = path.join(ROOT, 'package.json');
  const rootPkg = readJson<RootPackageJson>(rootPkgFile);
  if (!rootPkg.workspaces.includes(pkgPath)) {
    rootPkg.workspaces.push(pkgPath);
    writeJson(rootPkgFile, rootPkg);
  }
}

function addScript(key: string, value: string) {
  const rootPkgFile = path.join(ROOT, 'package.json');
  const rootPkg = readJson<RootPackageJson>(rootPkgFile);
  rootPkg.scripts[key] = value;
  writeJson(rootPkgFile, rootPkg);
}

function addTsconfigRef(pkgPath: string) {
  const tscFile = path.join(ROOT, 'tsconfig.json');
  const tsc = readJson<{ files: unknown[]; references: { path: string }[] }>(tscFile);
  const ref = `./${pkgPath}`;
  if (!tsc.references.some((r) => r.path === ref)) {
    tsc.references.push({ path: ref });
    writeJson(tscFile, tsc);
  }
}

interface FirebaseJson {
  functions?: {
    source: string;
    codebase: string;
    ignore: string[];
    predeploy: string[];
  }[];
  hosting?:
    | {
        public: string;
        ignore: string[];
        rewrites: { source: string; destination: string }[];
      }
    | {
        target: string;
        public: string;
        ignore: string[];
        rewrites: { source: string; destination: string }[];
      }[];
  [key: string]: unknown;
}

function addFunctionsCodebase(name: string, pkgPath: string, scope: string) {
  const fbFile = path.join(ROOT, 'firebase.json');
  const fb = readJson<FirebaseJson>(fbFile);
  if (!fb.functions) fb.functions = [];
  const already = fb.functions.some((f) => f.codebase === name);
  if (!already) {
    fb.functions.push({
      source: pkgPath,
      codebase: name,
      ignore: ['node_modules', '.git', 'firebase-debug.log', '*.local', '**/.yarn/install-state.gz', '**/src/**/*.ts'],
      predeploy: [`yarn workspace @${scope}/${name} build`],
    });
  }
  writeJson(fbFile, fb);
}

function addHostingTarget(name: string, pkgPath: string) {
  const fbFile = path.join(ROOT, 'firebase.json');
  const fb = readJson<FirebaseJson>(fbFile);

  const entry = {
    target: name,
    public: `${pkgPath}/dist`,
    ignore: ['firebase.json', '**/.*', '**/node_modules/**'],
    rewrites: [{ source: '**', destination: '/index.html' }],
  };

  if (!fb.hosting) {
    fb.hosting = [entry];
  } else if (!Array.isArray(fb.hosting)) {
    // convert single-site hosting to multi-site array; tag the existing entry as "app"
    const existing = fb.hosting as Record<string, unknown>;
    if (!('target' in existing)) existing['target'] = 'app';
    fb.hosting = [existing as typeof entry, entry];
  } else {
    if (!fb.hosting.some((h) => 'target' in h && h.target === name)) {
      fb.hosting.push(entry);
    }
  }

  writeJson(fbFile, fb);
}

// ─── Frontend package generator ───────────────────────────────────────────────

const UI_OPTIONS = ['vuetify', 'tailwind', 'none'] as const;
type UIChoice = typeof UI_OPTIONS[number];

async function scaffoldFrontend(scope: string) {
  console.log('\n  Package name (e.g. "admin", "coach", "dashboard")');
  const name = await askPackageName('> ');
  const pkgDir = path.join(PACKAGES, name);

  if (fs.existsSync(pkgDir)) {
    console.log(`\n  ❌  packages/${name}/ already exists. Choose a different name.\n`);
    return;
  }

  const ui = await choose('\nUI framework:', UI_OPTIONS);

  console.log(`\n  Generating packages/${name}/...\n`);

  const fullName = `@${scope}/${name}`;
  const generated: string[] = [];

  // package.json
  const vuetifyDeps =
    ui === 'vuetify'
      ? { vuetify: '^4.1.0', '@mdi/font': '^7.4.47' }
      : {};
  const vuetifyDevDeps =
    ui === 'vuetify'
      ? { 'vite-plugin-vuetify': '^2.1.3' }
      : {};

  writeJson(path.join(pkgDir, 'package.json'), {
    name: fullName,
    version: '0.0.0',
    private: true,
    type: 'module',
    scripts: {
      dev: 'vite',
      'dev:emulate': 'VITE_AUTH_EMULATE=yes VITE_FIRESTORE_EMULATE=yes vite',
      build: 'run-p type-check "build-only {@}" --',
      'build-only': 'vite build',
      'type-check': 'vue-tsc --noEmit',
      lint: 'eslint . --fix',
      preview: 'vite preview',
    },
    dependencies: {
      [`@${scope}/shared`]: '*',
      firebase: '^11.0.0',
      pinia: '^3.0.0',
      'pinia-plugin-persistedstate': '^4.2.0',
      vue: '^3.5.0',
      'vue-router': '^4.4.5',
      ...vuetifyDeps,
    },
    devDependencies: {
      '@vitejs/plugin-vue': '^5.2.0',
      '@vue/tsconfig': '^0.7.0',
      'npm-run-all2': '^7.0.0',
      typescript: '5.4.2',
      vite: '^6.0.0',
      'vue-tsc': '^2.0.0',
      ...vuetifyDevDeps,
    },
  });
  generated.push(path.join(pkgDir, 'package.json'));

  // tsconfig.json
  writeJson(path.join(pkgDir, 'tsconfig.json'), {
    extends: '@vue/tsconfig/tsconfig.dom.json',
    compilerOptions: {
      strict: true,
      noImplicitAny: true,
      baseUrl: '.',
      paths: {
        '@/*': ['./src/*'],
        '@shared/*': ['../shared/src/*'],
      },
    },
    include: ['src/**/*', 'env.d.ts'],
    exclude: ['node_modules', 'dist'],
  });
  generated.push(path.join(pkgDir, 'tsconfig.json'));

  // index.html
  write(
    path.join(pkgDir, 'index.html'),
    `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${name.charAt(0).toUpperCase() + name.slice(1)}</title>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
`,
  );
  generated.push(path.join(pkgDir, 'index.html'));

  // env.d.ts
  write(
    path.join(pkgDir, 'env.d.ts'),
    `/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN: string;
  readonly VITE_FIREBASE_PROJECT_ID: string;
  readonly VITE_FIREBASE_STORAGE_BUCKET: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID: string;
  readonly VITE_FIREBASE_APP_ID: string;
  readonly VITE_AUTH_EMULATE?: string;
  readonly VITE_FIRESTORE_EMULATE?: string;
  readonly VITE_FUNCTIONS_EMULATE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
`,
  );
  generated.push(path.join(pkgDir, 'env.d.ts'));

  // .env.example
  write(
    path.join(pkgDir, '.env.example'),
    `VITE_FIREBASE_API_KEY=fake-api-key
VITE_FIREBASE_AUTH_DOMAIN=demo-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=demo-project
VITE_FIREBASE_STORAGE_BUCKET=demo-project.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=000000000000
VITE_FIREBASE_APP_ID=1:000000000000:web:0000000000000000

VITE_AUTH_EMULATE=yes
VITE_FIRESTORE_EMULATE=yes
`,
  );

  // vite.config.ts
  if (ui === 'vuetify') {
    write(
      path.join(pkgDir, 'vite.config.ts'),
      `import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import vuetify, { transformAssetUrls } from 'vite-plugin-vuetify';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [vue({ template: { transformAssetUrls } }), vuetify({ autoImport: true })],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@shared': fileURLToPath(new URL('../shared/src', import.meta.url)),
    },
  },
  server: { port: 3000 },
});
`,
    );
  } else {
    write(
      path.join(pkgDir, 'vite.config.ts'),
      `import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@shared': fileURLToPath(new URL('../shared/src', import.meta.url)),
    },
  },
  server: { port: 3000 },
});
`,
    );
  }
  generated.push(path.join(pkgDir, 'vite.config.ts'));

  // src/bootstrap/setupAdapters.ts
  const setupAdaptersContent =
    ui === 'vuetify'
      ? `import { createVuetify } from 'vuetify';
import 'vuetify/styles';
import '@mdi/font/css/materialdesignicons.css';
import type { UIPlugin } from '@shared/ports/UIFramework.port';
import type { DesignTokens } from '@shared/ports/DesignSystem.port';

export interface AdapterConfig {
  uiPlugin: UIPlugin;
  tokens: DesignTokens;
}

const defaultTokens: DesignTokens = {
  colors: {
    primary: '#1976D2',
    primaryVariant: '#1565C0',
    secondary: '#26C6DA',
    secondaryVariant: '#00ACC1',
    background: '#FAFAFA',
    surface: '#FFFFFF',
    error: '#B00020',
    success: '#388E3C',
    warning: '#F57C00',
    onPrimary: '#FFFFFF',
    onSecondary: '#000000',
    onBackground: '#000000',
    onSurface: '#000000',
    onError: '#FFFFFF',
  },
  typography: { fontFamily: "'Inter', sans-serif", baseFontSize: '16px' },
  shape: {
    smallBorderRadius: '4px',
    mediumBorderRadius: '8px',
    largeBorderRadius: '16px',
  },
  spacing: { unit: '8px' },
};

export async function setupAdapters(): Promise<AdapterConfig> {
  const vuetify = createVuetify({
    theme: {
      defaultTheme: 'light',
      themes: {
        light: {
          colors: {
            primary: defaultTokens.colors.primary,
            secondary: defaultTokens.colors.secondary,
            background: defaultTokens.colors.background,
            surface: defaultTokens.colors.surface,
            error: defaultTokens.colors.error,
            success: defaultTokens.colors.success,
            warning: defaultTokens.colors.warning,
          },
        },
      },
    },
    icons: { defaultSet: 'mdi' },
  });
  return { uiPlugin: vuetify as unknown as UIPlugin, tokens: defaultTokens };
}
`
      : `import type { UIPlugin } from '@shared/ports/UIFramework.port';
import type { DesignTokens } from '@shared/ports/DesignSystem.port';

export interface AdapterConfig {
  uiPlugin: UIPlugin;
  tokens: DesignTokens;
}

const defaultTokens: DesignTokens = {
  colors: {
    primary: '#1976D2',
    primaryVariant: '#1565C0',
    secondary: '#26C6DA',
    secondaryVariant: '#00ACC1',
    background: '#FAFAFA',
    surface: '#FFFFFF',
    error: '#B00020',
    success: '#388E3C',
    warning: '#F57C00',
    onPrimary: '#FFFFFF',
    onSecondary: '#000000',
    onBackground: '#000000',
    onSurface: '#000000',
    onError: '#FFFFFF',
  },
  typography: { fontFamily: "'Inter', sans-serif", baseFontSize: '16px' },
  shape: {
    smallBorderRadius: '4px',
    mediumBorderRadius: '8px',
    largeBorderRadius: '16px',
  },
  spacing: { unit: '8px' },
};

const noopPlugin: UIPlugin = { install: () => {} };

export async function setupAdapters(): Promise<AdapterConfig> {
  return { uiPlugin: noopPlugin, tokens: defaultTokens };
}
`;
  write(path.join(pkgDir, 'src/bootstrap/setupAdapters.ts'), setupAdaptersContent);
  generated.push(path.join(pkgDir, 'src/bootstrap/setupAdapters.ts'));

  // src/App.vue
  const appVueContent =
    ui === 'vuetify'
      ? `<template>
  <v-app>
    <router-view />
  </v-app>
</template>
`
      : `<template>
  <div id="app">
    <router-view />
  </div>
</template>
`;
  write(path.join(pkgDir, 'src/App.vue'), appVueContent);
  generated.push(path.join(pkgDir, 'src/App.vue'));

  // src/main.ts
  write(
    path.join(pkgDir, 'src/main.ts'),
    `import './helpers/firebase';

import { createApp } from 'vue';
import { createPinia } from 'pinia';
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate';
import { getAuth, onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';

import App from './App.vue';
import router from './router';
import { setupAdapters } from './bootstrap/setupAdapters';
import { useAuthStore } from './stores/auth';
import type { AuthUser } from '@shared/ports/Auth.port';

function toAuthUser(u: FirebaseUser): AuthUser {
  return {
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    emailVerified: u.emailVerified,
  };
}

async function bootstrap() {
  const app = createApp(App);

  app.use(createPinia().use(piniaPluginPersistedstate));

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

  onAuthStateChanged(auth, (firebaseUser) => {
    if (firebaseUser) authStore.setAuthUser(toAuthUser(firebaseUser));
    else authStore.clear();
  });

  app.use(router);

  const { uiPlugin } = await setupAdapters();
  app.use(uiPlugin);

  app.mount('#app');
}

void bootstrap();
`,
  );
  generated.push(path.join(pkgDir, 'src/main.ts'));

  // src/helpers/firebase.ts
  write(
    path.join(pkgDir, 'src/helpers/firebase.ts'),
    `import { getApps, initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';

const configs = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

async function setupFirestoreEmulator() {
  const { connectFirestoreEmulator, getFirestore } = await import('firebase/firestore');
  connectFirestoreEmulator(getFirestore(), '127.0.0.1', 8080);
}

async function setupFunctionsEmulator() {
  const { connectFunctionsEmulator, getFunctions } = await import('firebase/functions');
  connectFunctionsEmulator(getFunctions(), '127.0.0.1', 5001);
}

function initialize() {
  if (getApps().length === 0) {
    try {
      initializeApp(configs);

      if (import.meta.env.VITE_AUTH_EMULATE === 'yes') {
        connectAuthEmulator(getAuth(), 'http://127.0.0.1:9099', { disableWarnings: true });
      }
      if (import.meta.env.VITE_FIRESTORE_EMULATE === 'yes') {
        void setupFirestoreEmulator();
      }
      if (import.meta.env.VITE_FUNCTIONS_EMULATE === 'yes') {
        void setupFunctionsEmulator();
      }
    } catch (e) {
      console.warn('[firebase] init error', e);
    }
  }
  return getApps()[0];
}

export const firebaseApp = initialize();
`,
  );
  generated.push(path.join(pkgDir, 'src/helpers/firebase.ts'));

  // src/helpers/db/index.ts
  write(
    path.join(pkgDir, 'src/helpers/db/index.ts'),
    `import type { DatabaseProviderPort } from '@shared/ports/DatabaseProvider.port';
import { BrowserClientProvider } from '@shared/providers/BrowserClientProvider';
import { firebaseApp } from '../firebase';

export function getClientProvider(): DatabaseProviderPort {
  return new BrowserClientProvider({ app: firebaseApp });
}
`,
  );
  generated.push(path.join(pkgDir, 'src/helpers/db/index.ts'));

  // src/helpers/db/users.ts
  write(
    path.join(pkgDir, 'src/helpers/db/users.ts'),
    `import type { Optional } from '@shared/models/models';
import type { User } from '@shared/models/User';

export async function getUser(id: string): Promise<User | null> {
  const { getClientProvider } = await import('./index');
  const { UserDatabase } = await import('@shared/db/UserDatabase');
  return new UserDatabase({ provider: getClientProvider() }).get(id);
}

export async function updateUser(id: string, data: Optional<User>): Promise<void> {
  const { getClientProvider } = await import('./index');
  const { UserDatabase } = await import('@shared/db/UserDatabase');
  return new UserDatabase({ provider: getClientProvider() }).update(id, data);
}
`,
  );
  generated.push(path.join(pkgDir, 'src/helpers/db/users.ts'));

  // src/stores/auth.ts — copy identical to packages/app
  const authStoreSrc = path.join(PACKAGES, 'app/src/stores/auth.ts');
  if (fs.existsSync(authStoreSrc)) {
    fs.mkdirSync(path.join(pkgDir, 'src/stores'), { recursive: true });
    fs.copyFileSync(authStoreSrc, path.join(pkgDir, 'src/stores/auth.ts'));
    generated.push(path.join(pkgDir, 'src/stores/auth.ts'));
  }

  // src/router/index.ts — copy identical to packages/app
  const routerSrc = path.join(PACKAGES, 'app/src/router/index.ts');
  if (fs.existsSync(routerSrc)) {
    fs.mkdirSync(path.join(pkgDir, 'src/router'), { recursive: true });
    fs.copyFileSync(routerSrc, path.join(pkgDir, 'src/router/index.ts'));
    generated.push(path.join(pkgDir, 'src/router/index.ts'));
  }

  // src/views/
  const viewsDest = path.join(pkgDir, 'src/views');
  fs.mkdirSync(viewsDest, { recursive: true });
  if (ui === 'vuetify') {
    // Copy Vuetify-specific views from the reference app
    const viewsSrc = path.join(PACKAGES, 'app/src/views');
    if (fs.existsSync(viewsSrc)) {
      for (const file of fs.readdirSync(viewsSrc)) {
        fs.copyFileSync(path.join(viewsSrc, file), path.join(viewsDest, file));
        generated.push(path.join(viewsDest, file));
      }
    }
  } else {
    // Generate minimal plain Vue views (tailwind or none)
    write(
      path.join(viewsDest, 'SignInView.vue'),
      `<template>
  <div class="min-h-screen flex items-center justify-center">
    <div class="w-full max-w-sm p-8">
      <h1 class="text-2xl font-semibold mb-6">Sign In</h1>
      <form @submit.prevent="submit">
        <input v-model="email" type="email" placeholder="Email" required class="block w-full mb-3 px-3 py-2 border rounded" />
        <input v-model="password" type="password" placeholder="Password" required class="block w-full mb-3 px-3 py-2 border rounded" />
        <p v-if="error" class="text-red-600 mb-3 text-sm">{{ error }}</p>
        <button type="submit" :disabled="loading" class="w-full py-2 px-4 bg-blue-600 text-white rounded">
          {{ loading ? 'Signing in…' : 'Sign In' }}
        </button>
      </form>
    </div>
  </div>
</template>
<script setup lang="ts">
import { ref } from 'vue';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { useRouter } from 'vue-router';
const router = useRouter();
const email = ref('');
const password = ref('');
const error = ref('');
const loading = ref(false);
async function submit() {
  error.value = '';
  loading.value = true;
  try {
    await signInWithEmailAndPassword(getAuth(), email.value, password.value);
    await router.push('/');
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : 'Authentication failed';
  } finally {
    loading.value = false;
  }
}
</script>
`,
    );
    generated.push(path.join(viewsDest, 'SignInView.vue'));

    write(
      path.join(viewsDest, 'OnboardingView.vue'),
      `<template>
  <div class="min-h-screen flex items-center justify-center">
    <div class="text-center">
      <h1 class="text-3xl font-semibold mb-4">Welcome!</h1>
      <p class="text-gray-600 mb-6">Let's get you set up.</p>
      <button @click="complete" class="px-6 py-2 bg-blue-600 text-white rounded">Continue</button>
    </div>
  </div>
</template>
<script setup lang="ts">
import { useRouter } from 'vue-router';
const router = useRouter();
async function complete() {
  await router.push('/dashboard');
}
</script>
`,
    );
    generated.push(path.join(viewsDest, 'OnboardingView.vue'));

    write(
      path.join(viewsDest, 'DashboardView.vue'),
      `<template>
  <div class="p-8">
    <h1 class="text-2xl font-semibold mb-4">Dashboard</h1>
    <p class="text-gray-600">Your content goes here.</p>
  </div>
</template>
`,
    );
    generated.push(path.join(viewsDest, 'DashboardView.vue'));

    write(
      path.join(viewsDest, 'NotFoundView.vue'),
      `<template>
  <div class="min-h-screen flex items-center justify-center">
    <div class="text-center">
      <h1 class="text-6xl font-bold text-gray-300 mb-4">404</h1>
      <p class="text-xl text-gray-600 mb-6">Page Not Found</p>
      <button @click="router.push('/')" class="px-6 py-2 bg-blue-600 text-white rounded">Go Home</button>
    </div>
  </div>
</template>
<script setup lang="ts">
import { useRouter } from 'vue-router';
const router = useRouter();
</script>
`,
    );
    generated.push(path.join(viewsDest, 'NotFoundView.vue'));
  }

  // Update root configs
  addWorkspace(`packages/${name}`);
  addTsconfigRef(`packages/${name}`);
  addHostingTarget(name, `packages/${name}`);
  addScript(`dev:${name}`, `yarn workspace ${fullName} dev`);
  addScript(`build:${name}`, `yarn workspace ${fullName} build`);

  // Auto-format
  console.log('  Formatting generated files...');
  format(generated);

  console.log(`\n  ✅  Generated packages/${name}/`);
  console.log('\n  Files:');
  [
    `packages/${name}/package.json`,
    `packages/${name}/vite.config.ts`,
    `packages/${name}/src/main.ts`,
    `packages/${name}/src/App.vue`,
    `packages/${name}/src/bootstrap/setupAdapters.ts`,
    `packages/${name}/src/router/index.ts`,
    `packages/${name}/src/views/  (SignIn, Onboarding, Dashboard)`,
    `packages/${name}/src/stores/auth.ts`,
    `packages/${name}/src/helpers/  (firebase, db)`,
  ].forEach((f) => console.log(`    ${f}`));

  console.log('\n  Updated:');
  console.log('    package.json          → workspaces, dev:' + name + ', build:' + name);
  console.log('    tsconfig.json         → references');
  console.log('    firebase.json         → hosting target "' + name + '"');

  console.log('\n  Next steps:');
  console.log('    yarn install');
  console.log(`    cp packages/${name}/.env.example packages/${name}/.env.local`);
  console.log(`    yarn dev:${name}\n`);
}

// ─── Backend package generator ────────────────────────────────────────────────

const BACKEND_OPTIONS = ['cloud-functions', 'express', 'bun'] as const;
type BackendChoice = typeof BACKEND_OPTIONS[number];

async function scaffoldBackend(scope: string) {
  console.log('\n  Package name (e.g. "reports", "ai", "notifications")');
  const name = await askPackageName('> ');
  const pkgDir = path.join(PACKAGES, name);

  if (fs.existsSync(pkgDir)) {
    console.log(`\n  ❌  packages/${name}/ already exists. Choose a different name.\n`);
    return;
  }

  console.log('\nBackend runtime:\n');
  console.log('  cloud-functions  Firebase serverless (firebase deploy)');
  console.log('  express          Node.js server (Railway, Render, VPS...)');
  console.log('  bun              Bun HTTP server (faster startup than Node)');
  const backend = await choose('\nChoose backend:', BACKEND_OPTIONS);

  console.log(`\n  Generating packages/${name}/...\n`);

  const generated: string[] = [];

  if (backend === 'cloud-functions') {
    // package.json
    writeJson(path.join(pkgDir, 'package.json'), {
      name: `@${scope}/${name}`,
      version: '0.0.1',
      private: true,
      packageManager: 'yarn@4.5.3',
      type: 'commonjs',
      main: 'lib/index.js',
      engines: { node: '22' },
      scripts: {
        build: 'node build.mjs',
        deploy: `firebase deploy --only functions:${name}`,
        logs: 'firebase functions:log',
      },
      dependencies: {
        'firebase-admin': '^13.0.0',
        'firebase-functions': '^6.0.0',
      },
      devDependencies: {
        esbuild: '^0.25.0',
        typescript: '5.4.2',
      },
    });
    generated.push(path.join(pkgDir, 'package.json'));

    // tsconfig.json
    writeJson(path.join(pkgDir, 'tsconfig.json'), {
      compilerOptions: {
        module: 'commonjs',
        noImplicitReturns: true,
        noUnusedLocals: true,
        outDir: 'lib',
        sourceMap: true,
        strict: true,
        target: 'es2022',
        lib: ['es2022'],
        esModuleInterop: true,
        skipLibCheck: true,
        baseUrl: '.',
        paths: { '@shared/*': ['../shared/src/*'] },
      },
      compileOnSave: true,
      include: ['src'],
    });
    generated.push(path.join(pkgDir, 'tsconfig.json'));

    // build.mjs
    write(
      path.join(pkgDir, 'build.mjs'),
      `import { build } from 'esbuild';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outfile: 'lib/index.js',
  external: ['firebase-admin', 'firebase-functions', 'firebase-admin/*', 'firebase-functions/*'],
  alias: {
    '@${scope}/adapter-cloud-functions': resolve(
      __dirname,
      '../adapters/backend/cloud-functions/src/CloudFunctionsAdapter.ts',
    ),
    '@${scope}/shared': resolve(__dirname, '../shared/src/index.ts'),
  },
});

console.log('[${name}] build complete → lib/index.js');
`,
    );
    generated.push(path.join(pkgDir, 'build.mjs'));

    // src/index.ts
    write(
      path.join(pkgDir, 'src/index.ts'),
      `import * as admin from 'firebase-admin';
import { CloudFunctionsAdapter } from '@${scope}/adapter-cloud-functions';

if (!admin.apps.length) {
  admin.initializeApp();
}

const adapter = new CloudFunctionsAdapter();

// ─── Register functions below ─────────────────────────────────────────────────

adapter.registerCallable('ping', async (_data, _ctx) => {
  return { pong: true, timestamp: new Date().toISOString() };
});

// ─────────────────────────────────────────────────────────────────────────────

export = adapter.getExports();
`,
    );
    generated.push(path.join(pkgDir, 'src/index.ts'));

    // Update firebase.json + workspaces
    addWorkspace(`packages/${name}`);
    addFunctionsCodebase(name, `packages/${name}`, scope);
    addScript(`${name}:build`, `yarn workspace @${scope}/${name} build`);
  } else {
    // express or bun
    const isExpress = backend === 'express';
    const adapterPkg = `@${scope}/adapter-${backend}`;
    const adapterClass = isExpress ? 'ExpressAdapter' : 'BunAdapter';
    const adapterSrcPath = isExpress
      ? `../adapters/backend/express/src/ExpressAdapter.ts`
      : `../adapters/backend/bun/src/BunAdapter.ts`;

    // package.json
    const deps = isExpress
      ? {
          [`@${scope}/adapter-express`]: '*',
          [`@${scope}/shared`]: '*',
          'firebase-admin': '^13.0.0',
          cors: '^2.8.5',
          express: '^4.18.0',
        }
      : {
          [`@${scope}/adapter-bun`]: '*',
          [`@${scope}/shared`]: '*',
          'firebase-admin': '^13.0.0',
          'hono': '^4.0.0',
        };

    const devDeps = isExpress
      ? {
          '@types/cors': '^2.8.17',
          '@types/express': '^5.0.0',
          esbuild: '^0.25.0',
          tsx: '^4.22.0',
          typescript: '5.4.2',
        }
      : {
          '@types/bun': '^1.0.0',
          esbuild: '^0.25.0',
          typescript: '5.4.2',
        };

    writeJson(path.join(pkgDir, 'package.json'), {
      name: `@${scope}/${name}`,
      version: '0.0.1',
      private: true,
      type: 'module',
      main: 'lib/index.js',
      scripts: {
        // Bun runs TypeScript natively — no tsx needed
        dev: 'bun --watch src/index.ts',
        build: 'bun build.mjs',
        start: 'bun lib/index.js',
      },
      dependencies: deps,
      devDependencies: devDeps,
    });
    generated.push(path.join(pkgDir, 'package.json'));

    // build.mjs
    write(
      path.join(pkgDir, 'build.mjs'),
      `import { build } from 'esbuild';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  outfile: 'lib/index.js',
  external: ['firebase-admin'],
  alias: {
    '${adapterPkg}': resolve(__dirname, '${adapterSrcPath}'),
    '@${scope}/shared': resolve(__dirname, '../shared/src/index.ts'),
  },
});

console.log('[${name}] build complete → lib/index.js');
`,
    );
    generated.push(path.join(pkgDir, 'build.mjs'));

    // src/index.ts
    write(
      path.join(pkgDir, 'src/index.ts'),
      `import * as admin from 'firebase-admin';
import { ${adapterClass} } from '${adapterPkg}';
import { initAdmin } from '../../shared/src/helpers/initAdmin';
import { withAuth } from '../../shared/src/helpers/backend';

// Reads SERVICE_ACCOUNT_JSON / SERVICE_ACCOUNT_PATH / GOOGLE_APPLICATION_CREDENTIALS / ADC
initAdmin();

const adapter = new ${adapterClass}({
  verifyToken: (token) => admin.auth().verifyIdToken(token),
});

// ─── Register your routes and callables below ─────────────────────────────────

adapter.registerCallable('ping', async () => {
  return { pong: true, timestamp: new Date().toISOString() };
});

// adapter.registerCallable('getProfile', (_data, ctx) =>
//   withAuth(ctx, async (uid) => {
//     // Use database classes from shared — same class, different provider
//     // const { AdminClientProvider } = await import('../../shared/src/providers/AdminClientProvider');
//     // const { UserDatabase } = await import('../../shared/src/db/UserDatabase');
//     // return new UserDatabase({ provider: new AdminClientProvider({ context: { auth: { uid } } }) }).get(uid);
//   }),
// );

// ─────────────────────────────────────────────────────────────────────────────

void adapter.start(parseInt(process.env.PORT ?? '8080'));
`,
    );
    generated.push(path.join(pkgDir, 'src/index.ts'));

    addWorkspace(`packages/${name}`);
    addScript(`${name}:dev`, `yarn workspace @${scope}/${name} dev`);
    addScript(`${name}:build`, `yarn workspace @${scope}/${name} build`);
  }

  // Auto-format
  console.log('  Formatting generated files...');
  format(generated);

  console.log(`\n  ✅  Generated packages/${name}/ (${backend})`);
  console.log('\n  Updated:');
  console.log('    package.json    → workspaces + ' + name + ' scripts');
  if (backend === 'cloud-functions') {
    console.log('    firebase.json   → new "' + name + '" codebase added to functions[]');
  }

  console.log('\n  Next steps:');
  console.log('    yarn install');
  if (backend === 'cloud-functions') {
    console.log(`    yarn ${name}:build`);
    console.log('    firebase emulators:start --project demo-project');
  } else if (backend === 'express') {
    console.log(`    yarn workspace @${scope}/adapter-express add express cors`);
    console.log(`    yarn workspace @${scope}/adapter-express add -D @types/express @types/cors`);
    console.log(`    yarn ${name}:dev`);
  } else {
    console.log('    bun packages/' + name + '/src/index.ts');
  }
  console.log();
}

// ─── Switch adapter ───────────────────────────────────────────────────────────

type BackendAdapterChoice = 'cloud-functions' | 'express' | 'bun';
type FrontendUIChoice = 'vuetify' | 'tailwind' | 'none';

function detectBackendAdapter(indexContent: string): BackendAdapterChoice | null {
  if (indexContent.includes('CloudFunctionsAdapter')) return 'cloud-functions';
  if (indexContent.includes('ExpressAdapter')) return 'express';
  if (indexContent.includes('BunAdapter')) return 'bun';
  return null;
}

function detectFrontendUI(setupAdaptersContent: string): FrontendUIChoice {
  if (setupAdaptersContent.includes('createVuetify')) return 'vuetify';
  if (setupAdaptersContent.includes('tailwind')) return 'tailwind';
  return 'none';
}

function extractMiddleSection(indexContent: string): string {
  const startMarker = '// ─── Register';
  const endMarker = '// ─────────────────────────────────────────────────────────────────────────────';
  const startIdx = indexContent.indexOf(startMarker);
  const endIdx = indexContent.indexOf(endMarker);
  if (startIdx === -1 || endIdx === -1) return '';
  return indexContent.slice(startIdx, endIdx + endMarker.length);
}

function buildBackendIndexTs(adapter: BackendAdapterChoice, scope: string, middleSection: string): string {
  const topMap: Record<BackendAdapterChoice, string> = {
    'cloud-functions': `import * as admin from 'firebase-admin';
import { CloudFunctionsAdapter } from '@${scope}/adapter-cloud-functions';

admin.initializeApp();

const adapter = new CloudFunctionsAdapter();`,
    express: `import * as admin from 'firebase-admin';
import { ExpressAdapter } from '@${scope}/adapter-express';

admin.initializeApp();

const adapter = new ExpressAdapter();`,
    bun: `import * as admin from 'firebase-admin';
import { BunAdapter } from '@${scope}/adapter-bun';

admin.initializeApp();

const adapter = new BunAdapter();`,
  };

  const bottomMap: Record<BackendAdapterChoice, string> = {
    'cloud-functions': `export = adapter.getExports();`,
    express: `void adapter.start(parseInt(process.env.PORT ?? '8080'));`,
    bun: `void adapter.start(parseInt(process.env.PORT ?? '8080'));`,
  };

  return `${topMap[adapter]}\n\n${middleSection}\n\n${bottomMap[adapter]}\n`;
}

function switchBackendPackageJson(
  pkgJson: Record<string, unknown>,
  from: BackendAdapterChoice,
  to: BackendAdapterChoice,
  scope: string,
): Record<string, unknown> {
  const deps = (pkgJson.dependencies ?? {}) as Record<string, string>;
  const devDeps = (pkgJson.devDependencies ?? {}) as Record<string, string>;

  // Remove old adapter-specific deps
  if (from === 'cloud-functions') {
    delete deps['firebase-functions'];
  } else if (from === 'express') {
    delete deps[`@${scope}/adapter-express`];
    delete deps['cors'];
    delete deps['express'];
    delete devDeps['@types/cors'];
    delete devDeps['@types/express'];
    delete devDeps['tsx'];
  } else if (from === 'bun') {
    delete deps[`@${scope}/adapter-bun`];
    delete deps['hono'];
    delete devDeps['@types/bun'];
  }

  // Add new adapter-specific deps
  if (to === 'cloud-functions') {
    deps['firebase-functions'] = '^6.0.0';
  } else if (to === 'express') {
    deps[`@${scope}/adapter-express`] = '*';
    deps['cors'] = '^2.8.5';
    deps['express'] = '^4.18.0';
    devDeps['@types/cors'] = '^2.8.17';
    devDeps['@types/express'] = '^5.0.0';
    devDeps['tsx'] = '^4.22.0';
  } else if (to === 'bun') {
    deps[`@${scope}/adapter-bun`] = '*';
    deps['hono'] = '^4.0.0';
    devDeps['@types/bun'] = '^1.0.0';
    delete devDeps['tsx'];
  }

  // Update type field
  pkgJson.type = to === 'cloud-functions' ? 'commonjs' : 'module';

  // Update scripts
  const scripts = (pkgJson.scripts ?? {}) as Record<string, string>;
  if (to === 'cloud-functions') {
    delete scripts['dev'];
    delete scripts['start'];
  } else if (to === 'bun') {
    scripts['dev'] = 'bun --watch src/index.ts';
    scripts['build'] = 'bun build.mjs';
    scripts['start'] = 'bun lib/index.js';
  } else {
    scripts['dev'] = 'tsx watch src/index.ts';
    scripts['build'] = 'node build.mjs';
    scripts['start'] = 'node lib/index.js';
  }

  return { ...pkgJson, dependencies: deps, devDependencies: devDeps, scripts };
}

function switchBuildMjs(to: BackendAdapterChoice, scope: string, pkgDir: string): string {
  const pkgName = path.basename(pkgDir);

  const format = to === 'cloud-functions' ? 'cjs' : 'esm';

  const adapterPkgKey =
    to === 'cloud-functions'
      ? `@${scope}/adapter-cloud-functions`
      : to === 'express'
        ? `@${scope}/adapter-express`
        : `@${scope}/adapter-bun`;

  const adapterSrcPath =
    to === 'cloud-functions'
      ? `'../adapters/backend/cloud-functions/src/CloudFunctionsAdapter.ts'`
      : to === 'express'
        ? `'../adapters/backend/express/src/ExpressAdapter.ts'`
        : `'../adapters/backend/bun/src/BunAdapter.ts'`;

  const externalArr =
    to === 'cloud-functions'
      ? `['firebase-admin', 'firebase-functions', 'firebase-admin/*', 'firebase-functions/*']`
      : `['firebase-admin']`;

  return `import { build } from 'esbuild';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: '${format}',
  outfile: 'lib/index.js',
  external: ${externalArr},
  alias: {
    '${adapterPkgKey}': resolve(__dirname, ${adapterSrcPath}),
    '@${scope}/shared': resolve(__dirname, '../shared/src/index.ts'),
  },
});

console.log('[${pkgName}] build complete → lib/index.js');
`;
}

async function scaffoldSwitchBackend(scope: string) {
  // Scan for backend packages
  const entries = fs.readdirSync(PACKAGES, { withFileTypes: true });
  const backendPkgs: string[] = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const indexPath = path.join(PACKAGES, e.name, 'src/index.ts');
    if (!fs.existsSync(indexPath)) continue;
    const content = fs.readFileSync(indexPath, 'utf-8');
    if (
      content.includes('CloudFunctionsAdapter') ||
      content.includes('ExpressAdapter') ||
      content.includes('BunAdapter')
    ) {
      backendPkgs.push(e.name);
    }
  }

  if (backendPkgs.length === 0) {
    console.log('\n  No backend packages found.\n');
    return;
  }

  const pkgName = await choose('\nSelect backend package to switch:', backendPkgs as readonly string[] as readonly `${string}`[]);

  const pkgDir = path.join(PACKAGES, pkgName);
  const indexPath = path.join(pkgDir, 'src/index.ts');
  const indexContent = fs.readFileSync(indexPath, 'utf-8');
  const currentAdapter = detectBackendAdapter(indexContent);

  console.log(`\n  Current adapter: ${currentAdapter ?? 'unknown'}`);

  const ADAPTER_OPTIONS = ['cloud-functions', 'express', 'bun'] as const;
  const targetAdapter = await choose('\nSwitch to:', ADAPTER_OPTIONS);

  if (targetAdapter === currentAdapter) {
    console.log(`\n  Already using ${targetAdapter}. Nothing to do.\n`);
    return;
  }

  console.log(`\n  Switching ${pkgName} from ${currentAdapter ?? 'unknown'} → ${targetAdapter}...\n`);

  const changed: string[] = [];

  // 1. Rewrite src/index.ts
  const middleSection = extractMiddleSection(indexContent);
  const newIndexContent = buildBackendIndexTs(targetAdapter, scope, middleSection);
  write(indexPath, newIndexContent);
  changed.push(indexPath);

  // 2. Update package.json
  const pkgJsonPath = path.join(pkgDir, 'package.json');
  const pkgJson = readJson<Record<string, unknown>>(pkgJsonPath);
  const updatedPkgJson = switchBackendPackageJson(pkgJson, currentAdapter ?? 'cloud-functions', targetAdapter, scope);
  writeJson(pkgJsonPath, updatedPkgJson);
  changed.push(pkgJsonPath);

  // 3. Update build.mjs
  const buildMjsPath = path.join(pkgDir, 'build.mjs');
  if (fs.existsSync(buildMjsPath)) {
    const newBuildContent = switchBuildMjs(targetAdapter, scope, pkgDir);
    write(buildMjsPath, newBuildContent);
    changed.push(buildMjsPath);
  }

  // 4. Update firebase.json
  const fbFile = path.join(ROOT, 'firebase.json');
  const fb = readJson<FirebaseJson>(fbFile);
  if (!fb.functions) fb.functions = [];

  if (currentAdapter === 'cloud-functions' && targetAdapter !== 'cloud-functions') {
    // Remove codebase entry for this package
    fb.functions = fb.functions.filter((f) => f.source !== `packages/${pkgName}`);
    writeJson(fbFile, fb);
    changed.push(fbFile);
  } else if (currentAdapter !== 'cloud-functions' && targetAdapter === 'cloud-functions') {
    // Add codebase entry back
    const codebaseName = pkgName;
    if (!fb.functions.some((f) => f.source === `packages/${pkgName}`)) {
      fb.functions.push({
        source: `packages/${pkgName}`,
        codebase: codebaseName,
        ignore: ['node_modules', '.git', 'firebase-debug.log', '*.local', '**/.yarn/install-state.gz', '**/src/**/*.ts'],
        predeploy: [`yarn workspace @${scope}/${pkgName} build`],
      });
      writeJson(fbFile, fb);
      changed.push(fbFile);
    }
  }

  format(changed);

  console.log(`\n  ✅  Switched ${pkgName} → ${targetAdapter}`);
  console.log('\n  Modified files:');
  changed.forEach((f) => console.log(`    ${path.relative(ROOT, f)}`));
  console.log('\n  Next steps:');
  console.log('    yarn install');
  if (targetAdapter === 'cloud-functions') {
    console.log(`    yarn ${pkgName}:build`);
    console.log('    firebase emulators:start --project demo-project');
  } else if (targetAdapter === 'express') {
    console.log(`    yarn ${pkgName}:dev`);
  } else {
    console.log(`    bun packages/${pkgName}/src/index.ts`);
  }
  console.log();
}

async function scaffoldSwitchFrontend(scope: string) {
  // Scan for frontend packages: has vite.config.ts but NOT build.mjs
  const entries = fs.readdirSync(PACKAGES, { withFileTypes: true });
  const frontendPkgs: string[] = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const hasViteConfig = fs.existsSync(path.join(PACKAGES, e.name, 'vite.config.ts'));
    const hasBuildMjs = fs.existsSync(path.join(PACKAGES, e.name, 'build.mjs'));
    if (hasViteConfig && !hasBuildMjs) {
      frontendPkgs.push(e.name);
    }
  }

  if (frontendPkgs.length === 0) {
    console.log('\n  No frontend packages found.\n');
    return;
  }

  const pkgName = await choose('\nSelect frontend package to switch:', frontendPkgs as readonly string[] as readonly `${string}`[]);

  const pkgDir = path.join(PACKAGES, pkgName);
  const setupAdaptersPath = path.join(pkgDir, 'src/bootstrap/setupAdapters.ts');

  if (!fs.existsSync(setupAdaptersPath)) {
    console.log(`\n  Could not find src/bootstrap/setupAdapters.ts in packages/${pkgName}.\n`);
    return;
  }

  const setupContent = fs.readFileSync(setupAdaptersPath, 'utf-8');
  const currentUI = detectFrontendUI(setupContent);

  console.log(`\n  Current UI: ${currentUI}`);

  const FE_UI_OPTIONS = ['vuetify', 'tailwind', 'none'] as const;
  const targetUI = await choose('\nSwitch to:', FE_UI_OPTIONS);

  if (targetUI === currentUI) {
    console.log(`\n  Already using ${targetUI}. Nothing to do.\n`);
    return;
  }

  console.log(`\n  Switching ${pkgName} from ${currentUI} → ${targetUI}...\n`);

  const changed: string[] = [];

  // 1. Rewrite src/bootstrap/setupAdapters.ts
  const newSetupContent =
    targetUI === 'vuetify'
      ? `import { createVuetify } from 'vuetify';
import 'vuetify/styles';
import '@mdi/font/css/materialdesignicons.css';
import type { UIPlugin } from '@shared/ports/UIFramework.port';
import type { DesignTokens } from '@shared/ports/DesignSystem.port';

export interface AdapterConfig {
  uiPlugin: UIPlugin;
  tokens: DesignTokens;
}

const defaultTokens: DesignTokens = {
  colors: {
    primary: '#1976D2',
    primaryVariant: '#1565C0',
    secondary: '#26C6DA',
    secondaryVariant: '#00ACC1',
    background: '#FAFAFA',
    surface: '#FFFFFF',
    error: '#B00020',
    success: '#388E3C',
    warning: '#F57C00',
    onPrimary: '#FFFFFF',
    onSecondary: '#000000',
    onBackground: '#000000',
    onSurface: '#000000',
    onError: '#FFFFFF',
  },
  typography: { fontFamily: "'Inter', sans-serif", baseFontSize: '16px' },
  shape: {
    smallBorderRadius: '4px',
    mediumBorderRadius: '8px',
    largeBorderRadius: '16px',
  },
  spacing: { unit: '8px' },
};

export async function setupAdapters(): Promise<AdapterConfig> {
  const vuetify = createVuetify({
    theme: {
      defaultTheme: 'light',
      themes: {
        light: {
          colors: {
            primary: defaultTokens.colors.primary,
            secondary: defaultTokens.colors.secondary,
            background: defaultTokens.colors.background,
            surface: defaultTokens.colors.surface,
            error: defaultTokens.colors.error,
            success: defaultTokens.colors.success,
            warning: defaultTokens.colors.warning,
          },
        },
      },
    },
    icons: { defaultSet: 'mdi' },
  });
  return { uiPlugin: vuetify as unknown as UIPlugin, tokens: defaultTokens };
}
`
      : `import type { UIPlugin } from '@shared/ports/UIFramework.port';
import type { DesignTokens } from '@shared/ports/DesignSystem.port';

export interface AdapterConfig {
  uiPlugin: UIPlugin;
  tokens: DesignTokens;
}

const defaultTokens: DesignTokens = {
  colors: {
    primary: '#1976D2',
    primaryVariant: '#1565C0',
    secondary: '#26C6DA',
    secondaryVariant: '#00ACC1',
    background: '#FAFAFA',
    surface: '#FFFFFF',
    error: '#B00020',
    success: '#388E3C',
    warning: '#F57C00',
    onPrimary: '#FFFFFF',
    onSecondary: '#000000',
    onBackground: '#000000',
    onSurface: '#000000',
    onError: '#FFFFFF',
  },
  typography: { fontFamily: "'Inter', sans-serif", baseFontSize: '16px' },
  shape: {
    smallBorderRadius: '4px',
    mediumBorderRadius: '8px',
    largeBorderRadius: '16px',
  },
  spacing: { unit: '8px' },
};

const noopPlugin: UIPlugin = { install: () => {} };

export async function setupAdapters(): Promise<AdapterConfig> {
  return { uiPlugin: noopPlugin, tokens: defaultTokens };
}
`;
  write(setupAdaptersPath, newSetupContent);
  changed.push(setupAdaptersPath);

  // 2. Rewrite src/App.vue
  const appVuePath = path.join(pkgDir, 'src/App.vue');
  if (fs.existsSync(appVuePath)) {
    const newAppVue =
      targetUI === 'vuetify'
        ? `<template>\n  <v-app>\n    <router-view />\n  </v-app>\n</template>\n`
        : `<template>\n  <div id="app">\n    <router-view />\n  </div>\n</template>\n`;
    write(appVuePath, newAppVue);
    changed.push(appVuePath);
  }

  // 3. Update package.json
  const pkgJsonPath = path.join(pkgDir, 'package.json');
  const pkgJson = readJson<Record<string, unknown>>(pkgJsonPath);
  const deps = (pkgJson.dependencies ?? {}) as Record<string, string>;
  const devDeps = (pkgJson.devDependencies ?? {}) as Record<string, string>;

  // Remove old UI deps
  if (currentUI === 'vuetify') {
    delete deps['vuetify'];
    delete deps['@mdi/font'];
    delete devDeps['vite-plugin-vuetify'];
  } else if (currentUI === 'tailwind') {
    delete deps['tailwindcss'];
    delete devDeps['tailwindcss'];
    delete devDeps['@tailwindcss/vite'];
  }

  // Add new UI deps
  if (targetUI === 'vuetify') {
    deps['vuetify'] = '^4.1.0';
    deps['@mdi/font'] = '^7.4.47';
    devDeps['vite-plugin-vuetify'] = '^2.1.3';
  } else if (targetUI === 'tailwind') {
    devDeps['tailwindcss'] = '^4.0.0';
    devDeps['@tailwindcss/vite'] = '^4.0.0';
  }

  writeJson(pkgJsonPath, { ...pkgJson, dependencies: deps, devDependencies: devDeps });
  changed.push(pkgJsonPath);

  // 4. Update vite.config.ts
  const viteConfigPath = path.join(pkgDir, 'vite.config.ts');
  if (fs.existsSync(viteConfigPath)) {
    let newViteConfig: string;
    if (targetUI === 'vuetify') {
      newViteConfig = `import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import vuetify, { transformAssetUrls } from 'vite-plugin-vuetify';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [vue({ template: { transformAssetUrls } }), vuetify({ autoImport: true })],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@shared': fileURLToPath(new URL('../shared/src', import.meta.url)),
    },
  },
  server: { port: 3000 },
});
`;
    } else if (targetUI === 'tailwind') {
      newViteConfig = `import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@shared': fileURLToPath(new URL('../shared/src', import.meta.url)),
    },
  },
  server: { port: 3000 },
});
`;
    } else {
      newViteConfig = `import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@shared': fileURLToPath(new URL('../shared/src', import.meta.url)),
    },
  },
  server: { port: 3000 },
});
`;
    }
    write(viteConfigPath, newViteConfig);
    changed.push(viteConfigPath);
  }

  format(changed);

  console.log(`\n  ✅  Switched ${pkgName} → ${targetUI}`);
  console.log('\n  Modified files:');
  changed.forEach((f) => console.log(`    ${path.relative(ROOT, f)}`));
  console.log('\n  Next steps:');
  console.log('    yarn install');
  console.log(`    yarn dev:${pkgName}\n`);
}

async function scaffoldSwitch(scope: string) {
  const SWITCH_TARGETS = ['Backend package  — change runtime adapter', 'Frontend package  — change UI library'] as const;
  const target = await choose('\nWhat do you want to switch?', SWITCH_TARGETS);

  if (target === SWITCH_TARGETS[0]) {
    await scaffoldSwitchBackend(scope);
  } else {
    await scaffoldSwitchFrontend(scope);
  }
}

// ─── Entity generator ─────────────────────────────────────────────────────────

async function scaffoldEntity() {
  console.log('\n  Entity name (singular, e.g. "notification", "post", "comment")');
  const name = await askPackageName('> ');
  const PascalName = toPascal(name);

  const fieldsInput = await ask(
    '\n  Fields (comma-separated, e.g. "title, body, status")\n  Leave blank for no extra fields\n> ',
  );
  const fields = fieldsInput
    .split(',')
    .map((f) => f.trim())
    .filter(Boolean);

  const collectionType = await choose('\n  Collection type:', [
    'Top-level collection',
    'Subcollection (child of another)',
  ] as const);
  const isSubcollection = collectionType === 'Subcollection (child of another)';

  let parentEntityName = '';
  let ParentPascalName = '';

  if (isSubcollection) {
    console.log('\n  Parent entity name (e.g. "user", "post")');
    parentEntityName = await askPackageName('> ');
    ParentPascalName = toPascal(parentEntityName);
  }

  const defaultCol = name.replace(/-/g, '') + 's';
  const colInput = await ask(`\n  Firestore collection name (default: "${defaultCol}")\n> `);
  const collectionName = colInput.trim() || defaultCol;

  const modelPath = path.join(SHARED_SRC, 'models', `${PascalName}.ts`);
  const dbPath = path.join(SHARED_SRC, 'db', `${PascalName}Database.ts`);
  const dbIndexPath = path.join(SHARED_SRC, 'db', 'index.ts');
  const modelsIndexPath = path.join(SHARED_SRC, 'models', 'index.ts');

  const generated: string[] = [];

  // Model
  const fieldLines =
    fields.length > 0 ? fields.map((f) => `  ${f}: string;`).join('\n') : '  // Add your fields here';
  write(
    modelPath,
    `import type { Model } from './models';

export interface ${PascalName} extends Model {
${fieldLines}
}
`,
  );
  generated.push(modelPath);

  // Database class
  let dbContent: string;
  if (isSubcollection) {
    dbContent = `import type { ${PascalName} } from '../models/${PascalName}';
import { ChildDatabase } from './ChildDatabase';
import type { ChildDatabaseOptions } from './ChildDatabase';
import { ${ParentPascalName}Database } from './${ParentPascalName}Database';

export class ${PascalName}Database extends ChildDatabase<${PascalName}, ${ParentPascalName}Database> {
  collectionName(): string {
    return '${collectionName}';
  }
}

export type ${PascalName}DatabaseOptions = ChildDatabaseOptions<${ParentPascalName}Database>;
`;
  } else {
    dbContent = `import type { ${PascalName} } from '../models/${PascalName}';
import { BaseDatabase } from './BaseDatabase';
import type { DatabaseOptions } from './BaseDatabase';

export class ${PascalName}Database extends BaseDatabase<${PascalName}> {
  constructor(options: DatabaseOptions) {
    super(options);
  }

  collectionName(): string {
    return '${collectionName}';
  }
}
`;
  }
  write(dbPath, dbContent);
  generated.push(dbPath);

  // Store
  const storePath = path.join(SHARED_SRC, 'stores', `${PascalName}Store.ts`);
  const storesIndexPath = path.join(SHARED_SRC, 'stores', 'index.ts');
  const storeComment = isSubcollection
    ? `// Partitioned by parentId — instantiate with the parent's ID`
    : `// TODO: inject your database instance here`;
  const storeReadFromDb = isSubcollection
    ? `    // const db = new ${PascalName}Database({ provider: getClientProvider(), parentId: '<${parentEntityName}-id>', parentDb: ${parentEntityName}Db });
    // return db.listAll();`
    : `    // const db = new ${PascalName}Database({ provider: getClientProvider() });
    // return db.listAll();`;
  const storeContent = `import { defineArrayCacheStore } from './cache';
import type { ${PascalName} } from '../models/${PascalName}';

${storeComment}
export const use${PascalName}Store = defineArrayCacheStore<${PascalName}>(
  '${collectionName}',
  [],
  async () => {
${storeReadFromDb}
    return [];
  },
);
`;
  write(storePath, storeContent);
  generated.push(storePath);

  // Update shared index files
  appendToIndex(modelsIndexPath, `export type { ${PascalName} } from './${PascalName}';`);
  appendToIndex(dbIndexPath, `export { ${PascalName}Database } from './${PascalName}Database';`);
  appendToIndex(storesIndexPath, `export { use${PascalName}Store } from './${PascalName}Store';`);
  generated.push(modelsIndexPath, dbIndexPath, storesIndexPath);

  format(generated);

  console.log(`\n  ✅  Generated ${PascalName} entity`);
  console.log('\n  Files:');
  console.log(`    packages/shared/src/models/${PascalName}.ts`);
  console.log(`    packages/shared/src/db/${PascalName}Database.ts`);
  console.log(`    packages/shared/src/stores/${PascalName}Store.ts`);
  console.log('\n  Updated:');
  console.log('    packages/shared/src/models/index.ts');
  console.log('    packages/shared/src/db/index.ts');
  console.log('    packages/shared/src/stores/index.ts');
  console.log('\n  Usage:');
  if (isSubcollection) {
    const parentDbVar = parentEntityName + 'Db';
    console.log(`    const ${parentDbVar} = new ${ParentPascalName}Database({ provider: getClientProvider() });`);
    console.log(
      `    const db = new ${PascalName}Database({ provider: getClientProvider(), parentId: '<${parentEntityName}-id>', parentDb: ${parentDbVar} });`,
    );
    console.log(`    // Firestore path: ${parentEntityName}s/<id>/${collectionName}`);
  } else {
    console.log(`    const db = new ${PascalName}Database({ provider: getClientProvider() });`);
    console.log(`    // Firestore path: ${collectionName}`);
  }
  console.log();
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log('\n🔧  vue-firebase-express scaffold\n');

  const ACTIONS = [
    'Frontend package  — new Vue app (admin, coach, dashboard...)',
    'Backend package   — new API codebase (cloud-functions, express, bun)',
    'Entity            — new Firestore collection (model + database class)',
    'Switch adapter    — change backend runtime or frontend UI library',
  ] as const;

  const action = await choose('What do you want to scaffold?', ACTIONS);
  const scope = projectScope();

  if (action === ACTIONS[0]) {
    await scaffoldFrontend(scope);
  } else if (action === ACTIONS[1]) {
    await scaffoldBackend(scope);
  } else if (action === ACTIONS[2]) {
    await scaffoldEntity();
  } else {
    await scaffoldSwitch(scope);
  }
}

main().catch((err) => {
  console.error('\n❌  Scaffold failed:', err);
  process.exit(1);
});
