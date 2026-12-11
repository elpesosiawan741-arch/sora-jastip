import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router';
import { afterLoginPath } from '../lib/captureBookmark';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { Alert, Button, Field, Input, errorMessage, fb, useAuth } from '@sora/client';

export function LoginPage() {
  const { user, role, loading, signOut } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!loading && user && role && role !== 'customer') return <Navigate to={afterLoginPath()} replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await signInWithEmailAndPassword(fb().auth, email.trim(), password);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-50 px-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-sm ring-1 ring-ink-100">
        <p className="text-lg font-extrabold tracking-tight">
          Sora <span className="text-brand-700">Admin</span>
        </p>
        <h1 className="mt-4 text-xl font-bold">Masuk ke dashboard</h1>
        {!loading && user && role === 'customer' ? (
          <div className="mt-5 space-y-4">
            <Alert tone="warning">Akun {user.email} bukan akun admin. Minta Super Admin memberi peran, lalu masuk ulang.</Alert>
            <Button variant="secondary" className="w-full" onClick={() => signOut()}>
              Keluar
            </Button>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="mt-5 space-y-4" noValidate>
            {error && <Alert tone="error">{error}</Alert>}
            <Field label="Email">
              <Input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Field label="Password">
              <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <Button type="submit" className="w-full" loading={busy}>
              Masuk
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
