import { initializeApp, getApps, applicationDefault, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { env } from './env';

let app: App;

export function firebaseApp(): App {
  if (!app) {
    const usingEmulator = !!process.env.FIRESTORE_EMULATOR_HOST;
    app =
      getApps()[0] ??
      initializeApp({
        projectId: env.projectId,
        storageBucket: env.storageBucket,
        ...(usingEmulator ? {} : { credential: applicationDefault() }),
      });
  }
  return app;
}

export const db = () => getFirestore(firebaseApp());
export const auth = () => getAuth(firebaseApp());

export const storageBucket = () => getStorage(firebaseApp()).bucket(env.storageBucket || `${env.projectId}.appspot.com`);
