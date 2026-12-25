import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { sendPasswordResetEmail } from 'firebase/auth';
import { Alert, Button, Field, Input, errorMessage, fb } from '@sora/client';
import { AuthShell } from '../components/AuthShell';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await sendPasswordResetEmail(fb().auth, email.trim());
      setSent(true);
    } catch (err) {
      // Don't reveal whether an email is registered.
      if ((err as { code?: string }).code === 'auth/user-not-found') setSent(true);
      else setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Lupa password" subtitle="Kami kirim link untuk membuat password baru ke email Anda." footer={<Link to="/masuk" className="font-semibold text-ink-900 underline underline-offset-4">Kembali ke halaman masuk</Link>}>
      {sent ? (
        <Alert tone="success">Jika email tersebut terdaftar, link reset password sudah dikirim. Periksa juga folder spam.</Alert>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {error && <Alert tone="error">{error}</Alert>}
          <Field label="Email">
            <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Button type="submit" className="w-full" size="lg" loading={busy}>
            Kirim link reset
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
