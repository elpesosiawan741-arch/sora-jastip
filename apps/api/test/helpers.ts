import { auth, db } from '../src/firebase';
import { createApp } from '../src/app';
import { seedSettings } from '../src/services/seed';

export const PROJECT_ID = process.env.GCLOUD_PROJECT ?? 'demo-sora-jastip';
const FS = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error('Integration tests must run against emulators: npm run test:emulator (from the repo root)');
}

export const app = createApp();

export async function resetEmulators() {
  await fetch(`http://${FS}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT_ID}/accounts`, { method: 'DELETE' });
}

export async function seed() {
  await seedSettings(() => undefined);
  // Fixtures and expected amounts here were written for whole-kg rounding with a 1 kg minimum.
  // Production now seeds 0.1 kg steps and a 0.5 kg minimum; that rule is covered by the shared unit tests.
  const cargo = db().collection('settings').doc('cargo');
  const snap = await cargo.get();
  await cargo.update({ value: { ...snap.data()!.value, roundingStepKg: 1, minChargeableKg: 1 } });
}

export const TEST_METHODS = [
  { id: 'bca', type: 'bank_transfer', label: 'BCA', accountName: 'Sora Jastip', accountNumber: '1234567890', instructions: '', active: true },
  { id: 'old', type: 'bank_transfer', label: 'Lama', accountName: '', accountNumber: '', instructions: '', active: false },
];

/** Seeded settings ship without payment methods; tests add some directly. */
export async function setPaymentMethods() {
  const ref = db().collection('settings').doc('general');
  const snap = await ref.get();
  await ref.update({ value: { ...snap.data()!.value, paymentMethods: TEST_METHODS } });
}

export interface TestUser {
  uid: string;
  email: string;
  token: string;
}

export async function signIn(email: string, password = 'secret123'): Promise<string> {
  const r = await fetch(
    `http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  const json = (await r.json()) as { idToken?: string };
  if (!json.idToken) throw new Error(`sign-in failed for ${email}: ${JSON.stringify(json)}`);
  return json.idToken;
}

export async function createUser(email: string, role?: string): Promise<TestUser> {
  const u = await auth().createUser({ email, password: 'secret123', displayName: email.split('@')[0] });
  if (role) {
    await auth().setCustomUserClaims(u.uid, { role });
    await db().collection('users').doc(u.uid).set({
      email,
      name: email,
      whatsapp: '',
      role,
      status: 'active',
      orderCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }
  return { uid: u.uid, email, token: await signIn(email) };
}

export const bearer = (u: TestUser) => ({ Authorization: `Bearer ${u.token}` });

export const sampleOrder = {
  items: [
    { url: 'https://jp.mercari.com/item/m12345', name: 'Tas Porter', quantity: 1, color: 'Hitam' },
    { url: 'https://www.amazon.co.jp/dp/B0TEST', quantity: 2, notes: 'Kalau bisa yang baru' },
  ],
  customerNotes: 'Tolong dicek kondisinya',
};
