import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { Alert, Button, Field, Input, errorMessage, fb, useAuth } from '@sora/client';
import { AuthShell, safeNext } from '../components/AuthShell';

export function LoginPage() {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!loading && user) return <Navigate to={next} replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await signInWithEmailAndPassword(fb().auth, email.trim(), password);
      navigate(next, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title="Masuk"
      subtitle="Masuk untuk mengirim request dan memantau pesanan."
      footer={
        <>
          Belum punya akun?{' '}
          <Link to={`/daftar?next=${encodeURIComponent(next)}`} className="font-semibold text-ink-900 underline underline-offset-4">
            Daftar
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Email">
          <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password">
          <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <div className="flex justify-end">
          <Link to="/lupa-password" className="py-1 text-sm font-medium text-ink-900 underline underline-offset-4">
            Lupa password?
          </Link>
        </div>
        <Button type="submit" className="w-full" size="lg" loading={busy}>
          Masuk
        </Button>
      </form>
    </AuthShell>
  );
}
