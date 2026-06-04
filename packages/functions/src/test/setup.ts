// Point Firebase SDKs at local emulators before any test imports admin/firestore
process.env['FIRESTORE_EMULATOR_HOST'] = '127.0.0.1:8080';
process.env['FIREBASE_AUTH_EMULATOR_HOST'] = '127.0.0.1:9099';
process.env['FIREBASE_STORAGE_EMULATOR_HOST'] = '127.0.0.1:9199';

// Suppress firebase-admin warning about credentials in emulator mode
process.env['GOOGLE_CLOUD_PROJECT'] = 'demo-project';
process.env['GCLOUD_PROJECT'] = 'demo-project';
