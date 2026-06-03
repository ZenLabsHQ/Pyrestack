// Pattern source: training-portal/packages/user/src/helpers/firebase.ts
import { getApps, initializeApp } from 'firebase/app';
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
