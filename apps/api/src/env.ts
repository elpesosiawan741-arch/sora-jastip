export const env = {
  port: Number(process.env.PORT ?? 3000),
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:5173,http://localhost:5174')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  projectId: process.env.FIREBASE_PROJECT_ID ?? process.env.GCLOUD_PROJECT ?? 'demo-sora-jastip',
  storageBucket: process.env.FIREBASE_STORAGE_BUCKET,
  trustProxy: Number(process.env.TRUST_PROXY ?? 0),
  isTest: process.env.NODE_ENV === 'test' || !!process.env.VITEST,
};

/** Problems that make a production start unsafe. Empty list = OK. Checked at startup when NODE_ENV=production. */
export function productionEnvProblems(e: NodeJS.ProcessEnv = process.env): string[] {
  const problems: string[] = [];
  const project = e.FIREBASE_PROJECT_ID ?? '';
  if (!project || project.startsWith('demo-') || project.includes('your-')) problems.push('FIREBASE_PROJECT_ID belum diisi dengan ID proyek Firebase asli');
  if (!e.FIREBASE_STORAGE_BUCKET || e.FIREBASE_STORAGE_BUCKET.includes('your-')) problems.push('FIREBASE_STORAGE_BUCKET belum diisi');
  for (const k of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST']) {
    if (e[k]) problems.push(`${k} masih terisi: hapus di produksi, kalau tidak API memakai emulator`);
  }
  if (!e.GOOGLE_APPLICATION_CREDENTIALS) problems.push('GOOGLE_APPLICATION_CREDENTIALS (path file service account) belum diisi');
  const origins = (e.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!origins.length) problems.push('CORS_ORIGINS kosong');
  for (const o of origins) {
    if (!o.startsWith('https://') || o.includes('example.com')) problems.push(`CORS_ORIGINS "${o}" harus domain asli dengan https://`);
  }
  if (!e.TRUST_PROXY) problems.push('TRUST_PROXY belum diisi (1 bila di belakang Caddy), rate limit per IP tidak akan akurat');
  return problems;
}
