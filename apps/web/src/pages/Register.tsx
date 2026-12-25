import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { createUserWithEmailAndPassword, sendEmailVerification, updateProfile } from 'firebase/auth';
import { Alert, Button, Field, Input, api, errorMessage, fb } from '@sora/client';
import { normalizeWhatsapp } from '@sora/shared';
import { track } from '../analytics';
import { AuthShell, safeNext } from '../components/AuthShell';

export function RegisterPage() {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', whatsapp: '', email: '', password: '', agree: false });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (form.name.trim().length < 2) return setError('Nama minimal 2 huruf');
    if (!normalizeWhatsapp(form.whatsapp)) return setError('Nomor WhatsApp tidak valid (contoh: 0812xxxxxxx)');
    if (form.password.length < 8) return setError('Password minimal 8 karakter');
    if (!form.agree) return setError('Setujui syarat layanan dan kebijakan privasi untuk melanjutkan');
    setBusy(true);
    try {
      const cred = await createUserWithEmailAndPassword(fb().auth, form.email.trim(), form.password);
      await updateProfile(cred.user, { displayName: form.name.trim() });
      await api('/me/profile', { method: 'PUT', body: { name: form.name, whatsapp: form.whatsapp } });
      track.signUp();
      sendEmailVerification(cred.user).catch(() => undefined);
      navigate(next, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title="Buat akun"
      subtitle="Gratis. Dipakai untuk mengirim request, menerima penawaran, dan melacak pesanan."
      footer={
        <>
          Sudah punya akun?{' '}
          <Link to={`/masuk?next=${encodeURIComponent(next)}`} className="font-semibold text-ink-900 underline underline-offset-4">
            Masuk
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Nama lengkap" required>
          <Input autoComplete="name" value={form.name} onChange={set('name')} maxLength={100} />
        </Field>
        <Field label="Nomor WhatsApp" required hint="Kami kabari status pesanan lewat nomor ini.">
          <Input type="tel" inputMode="tel" autoComplete="tel" placeholder="0812xxxxxxxx" value={form.whatsapp} onChange={set('whatsapp')} />
        </Field>
        <Field label="Email" required>
          <Input type="email" autoComplete="email" value={form.email} onChange={set('email')} />
        </Field>
        <Field label="Password" required hint="Minimal 8 karakter.">
          <Input type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />
        </Field>
        <label className="flex items-start gap-2.5 text-sm text-ink-700">
          <input type="checkbox" className="mt-0.5 h-5 w-5 flex-none accent-ink-900" checked={form.agree} onChange={set('agree')} />
          <span>
            Saya setuju data saya dipakai untuk memproses pesanan sesuai{' '}
            <a href="/kebijakan/syarat-layanan" target="_blank" rel="noopener noreferrer" className="font-medium text-ink-900 underline">syarat layanan</a> dan{' '}
            <a href="/kebijakan/kebijakan-privasi" target="_blank" rel="noopener noreferrer" className="font-medium text-ink-900 underline">kebijakan privasi</a> Sora Jastip.
          </span>
        </label>
        <Button type="submit" className="w-full" size="lg" loading={busy}>
          Daftar
        </Button>
      </form>
    </AuthShell>
  );
}
