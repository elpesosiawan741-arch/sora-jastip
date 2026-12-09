import { describe, expect, it } from 'vitest';
import { productionEnvProblems } from '../src/env';

const good = {
  FIREBASE_PROJECT_ID: 'sora-jastip-prod',
  FIREBASE_STORAGE_BUCKET: 'sora-jastip-prod.firebasestorage.app',
  GOOGLE_APPLICATION_CREDENTIALS: '/run/secrets/service-account.json',
  CORS_ORIGINS: 'https://sorajastip.com,https://admin.sorajastip.com',
  TRUST_PROXY: '1',
};

describe('production env check', () => {
  it('accepts a complete production config', () => {
    expect(productionEnvProblems(good)).toEqual([]);
  });
  it('flags demo project, emulator hosts, placeholder and http origins', () => {
    const p = productionEnvProblems({ ...good, FIREBASE_PROJECT_ID: 'demo-sora-jastip', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', CORS_ORIGINS: 'http://localhost:5173,https://www.example.com' });
    expect(p.join('\n')).toMatch(/FIREBASE_PROJECT_ID/);
    expect(p.join('\n')).toMatch(/FIRESTORE_EMULATOR_HOST/);
    expect(p.filter((x) => x.startsWith('CORS_ORIGINS'))).toHaveLength(2);
  });
});
