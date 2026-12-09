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
