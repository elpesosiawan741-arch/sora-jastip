import { Card, useAuth } from '@sora/client';
import { ProfileForm } from '../components/ProfileForm';

export function ProfilePage() {
  const { profile, user } = useAuth();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-bold leading-tight text-ink-900 sm:text-5xl">Profil</h1>
        <p className="mt-2 text-ink-700">Email: {user?.email}</p>
      </div>
      <Card>
        <ProfileForm initial={profile} submitLabel="Simpan profil" />
      </Card>
    </div>
  );
}
