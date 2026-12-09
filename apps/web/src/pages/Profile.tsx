import { Card, useAuth } from '@sora/client';
import { ProfileForm } from '../components/ProfileForm';

export function ProfilePage() {
  const { profile, user } = useAuth();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Profil</h1>
        <p className="mt-1 text-sm text-ink-600">Email: {user?.email}</p>
      </div>
      <Card>
        <ProfileForm initial={profile} submitLabel="Simpan profil" />
      </Card>
    </div>
  );
}
