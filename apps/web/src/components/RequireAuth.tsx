import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { PageLoader, useAuth } from '@sora/client';

export function RequireAuth({ children, allowMissingProfile = false }: { children: ReactNode; allowMissingProfile?: boolean }) {
  const { user, profile, loading } = useAuth();
  const location = useLocation();
  if (loading) return <PageLoader />;
  if (!user) return <Navigate to={`/masuk?next=${encodeURIComponent(location.pathname)}`} replace />;
  if (!profile && !allowMissingProfile) return <Navigate to={`/lengkapi-profil?next=${encodeURIComponent(location.pathname)}`} replace />;
  return <>{children}</>;
}
