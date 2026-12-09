import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '@sora/client';
import { AuthShell, safeNext } from '../components/AuthShell';
import { ProfileForm } from '../components/ProfileForm';

export function CompleteProfilePage() {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const navigate = useNavigate();
  const { profile } = useAuth();
  if (profile) return <Navigate to={next} replace />;
  return (
    <AuthShell title="Lengkapi profil" subtitle="Kami butuh nama dan nomor WhatsApp untuk memproses pesanan Anda.">
      <ProfileForm submitLabel="Simpan dan lanjutkan" showAddress={false} onSaved={() => navigate(next, { replace: true })} />
    </AuthShell>
  );
}
