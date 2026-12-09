import { fb } from './firebase';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: { path: string; message: string }[],
  ) {
    super(message);
  }
}

let baseUrl = '/api/v1';

export function setApiBaseUrl(url: string) {
  baseUrl = url.replace(/\/$/, '');
}

/** Calls the Sora Jastip API with the current user's Firebase ID token. */
export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  if (init.auth !== false) {
    const user = fb().auth.currentUser;
    if (user) headers.Authorization = `Bearer ${await user.getIdToken()}`;
  }
  let res: Response;
  try {
    res = await fetch(`${baseUrl}${path}`, {
      method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'network', 'Tidak bisa terhubung ke server. Periksa koneksi internet Anda.');
  }
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err = json?.error ?? {};
    throw new ApiError(res.status, err.code ?? 'error', err.message ?? 'Terjadi kesalahan', err.details);
  }
  return json as T;
}

/** Downloads a file (e.g. CSV export) from the API with the user's token. */
export async function apiDownload(path: string, filename: string): Promise<void> {
  const user = fb().auth.currentUser;
  const res = await fetch(`${baseUrl}${path}`, { headers: user ? { Authorization: `Bearer ${await user.getIdToken()}` } : {} });
  if (!res.ok) {
    const json = await res.json().catch(() => null);
    throw new ApiError(res.status, json?.error?.code ?? 'error', json?.error?.message ?? 'Gagal mengunduh');
  }
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.details?.length) return `${e.message}: ${e.details.map((d) => (d.path ? `${d.path} ${d.message}` : d.message)).join('; ')}`;
    return e.message;
  }
  const code = (e as { code?: string })?.code ?? '';
  const firebaseMessages: Record<string, string> = {
    'auth/invalid-credential': 'Email atau password salah',
    'auth/wrong-password': 'Email atau password salah',
    'auth/user-not-found': 'Email atau password salah',
    'auth/email-already-in-use': 'Email ini sudah terdaftar. Silakan masuk.',
    'auth/weak-password': 'Password minimal 8 karakter',
    'auth/invalid-email': 'Format email tidak valid',
    'auth/too-many-requests': 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.',
    'auth/network-request-failed': 'Koneksi bermasalah. Coba lagi.',
    'permission-denied': 'Anda tidak punya akses ke data ini',
  };
  if (firebaseMessages[code]) return firebaseMessages[code];
  return (e as Error)?.message ?? 'Terjadi kesalahan';
}
