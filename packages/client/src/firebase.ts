import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';
import { connectStorageEmulator, getStorage, type FirebaseStorage } from 'firebase/storage';

export interface ClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  appId: string;
  useEmulators: boolean;
}

/** Reads VITE_* variables. Both apps share the same variable names. */
export function configFromEnv(env: Record<string, string | undefined>): ClientConfig {
  const projectId = env.VITE_FIREBASE_PROJECT_ID || 'demo-sora-jastip';
  return {
    apiKey: env.VITE_FIREBASE_API_KEY || 'demo-api-key',
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
    projectId,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || `${projectId}.appspot.com`,
    appId: env.VITE_FIREBASE_APP_ID || 'demo-app',
    useEmulators: env.VITE_USE_EMULATORS === 'true',
  };
}

let services: { app: FirebaseApp; auth: Auth; db: Firestore; storage: FirebaseStorage; storageBase: string } | null = null;

export function initFirebase(config: ClientConfig) {
  if (services) return services;
  const app = getApps()[0] ?? initializeApp(config);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const storage = getStorage(app);
  let storageBase = 'https://firebasestorage.googleapis.com';
  if (config.useEmulators) {
    const host = typeof location !== 'undefined' ? location.hostname : '127.0.0.1';
    storageBase = `http://${host}:9199`;
    connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(db, host, 8080);
    connectStorageEmulator(storage, host, 9199);
  }
  services = { app, auth, db, storage, storageBase };
  return services;
}

export function fb() {
  if (!services) throw new Error('initFirebase() must be called first');
  return services;
}

/** Direct URL of a publicly readable Storage file (shop product photos); no token round-trip. */
export function publicStorageUrl(path: string): string {
  const { app, storageBase } = fb();
  return `${storageBase}/v0/b/${app.options.storageBucket}/o/${encodeURIComponent(path)}?alt=media`;
}
