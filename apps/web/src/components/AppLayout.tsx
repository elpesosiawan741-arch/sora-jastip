import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { Alert, cx, useAuth } from '@sora/client';
import { Logo } from './Logo';
import { WhatsAppFloat } from './WhatsAppFloat';
import { CartButton } from './CartButton';

const nav = [
  { to: '/toko', label: 'Toko', end: false },
  { to: '/akun/pesanan', label: 'Pesanan', end: false },
  { to: '/akun/request-baru', label: 'Request Baru', end: false },
  { to: '/akun/profil', label: 'Profil', end: false },
];

export function AppLayout() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  return (
    <div className="min-h-screen bg-washi pb-24">
      <header className="border-b border-ink-100 bg-white">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link to="/" aria-label="Beranda Sora Jastip">
            <Logo />
          </Link>
          <div className="flex items-center gap-2 text-sm sm:gap-3">
            <CartButton />
            <span className="hidden text-ink-600 sm:inline">Halo, {profile?.name?.split(' ')[0]}</span>
            <button
              type="button"
              className="min-h-11 rounded-button px-3 font-medium text-ink-700 hover:bg-washi"
              onClick={async () => {
                await signOut();
                navigate('/');
              }}
            >
              Keluar
            </button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-4xl gap-1 overflow-x-auto px-2 sm:px-4" aria-label="Menu akun">
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                cx(
                  'whitespace-nowrap border-b-[3px] px-3 py-3 text-sm font-semibold',
                  isActive ? 'border-shu-500 text-ink-900' : 'border-transparent text-ink-600 hover:text-ink-900',
                )
              }
            >
              {n.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
        {profile?.status === 'suspended' && (
          <Alert tone="warning" className="mb-5">
            Akun Anda sedang dinonaktifkan sehingga tidak bisa mengirim request baru. Silakan hubungi kami lewat WhatsApp.
          </Alert>
        )}
        <Outlet />
      </main>
      <WhatsAppFloat />
    </div>
  );
}
