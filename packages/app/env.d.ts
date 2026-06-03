/// <reference types="vite/client" />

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
  readonly VITE_BACKEND?: 'cloud-functions' | 'express' | 'bun';
  readonly VITE_BACKEND_URL?: string;
  readonly VITE_BACKEND_REGION?: string;
  readonly VITE_UI?: 'vuetify' | 'tailwind';
  readonly VITE_DESIGN_SYSTEM?: 'default' | 'shadcn' | 'daisyui';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
