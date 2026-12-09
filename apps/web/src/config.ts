import { configFromEnv, initFirebase, setApiBaseUrl } from '@sora/client';

export function bootstrap() {
  initFirebase(configFromEnv(import.meta.env as unknown as Record<string, string | undefined>));
  setApiBaseUrl(import.meta.env.VITE_API_URL || '/api/v1');
}
