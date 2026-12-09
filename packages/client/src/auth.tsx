import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { onIdTokenChanged, signOut as fbSignOut, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { isStaffRole, type Role } from '@sora/shared';
import { fb } from './firebase';

export interface Profile {
  name: string;
  email: string;
  whatsapp: string;
  role: Role;
  status: 'active' | 'suspended';
  address?: Record<string, string>;
}

interface AuthState {
  user: User | null;
  role: Role | null;
  profile: Profile | null;
  /** true until the first auth state and profile have loaded */
  loading: boolean;
  refreshRole: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileReady, setProfileReady] = useState(false);

  useEffect(() => {
    return onIdTokenChanged(fb().auth, async (u) => {
      setUser(u);
      if (u) {
        const token = await u.getIdTokenResult();
        setRole(isStaffRole(token.claims.role) ? token.claims.role : 'customer');
      } else {
        setRole(null);
      }
      setAuthReady(true);
    });
  }, []);

  useEffect(() => {
    if (!user) {
      setProfile(null);
      setProfileReady(true);
      return;
    }
    setProfileReady(false);
    return onSnapshot(
      doc(fb().db, 'users', user.uid),
      (snap) => {
        setProfile(snap.exists() ? (snap.data() as Profile) : null);
        setProfileReady(true);
      },
      () => {
        setProfile(null);
        setProfileReady(true);
      },
    );
  }, [user]);

  const refreshRole = useCallback(async () => {
    const u = fb().auth.currentUser;
    if (!u) return;
    const token = await u.getIdTokenResult(true);
    setRole(isStaffRole(token.claims.role) ? token.claims.role : 'customer');
  }, []);

  const signOut = useCallback(() => fbSignOut(fb().auth), []);

  return (
    <AuthContext.Provider value={{ user, role, profile, loading: !authReady || !profileReady, refreshRole, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
