import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router';
import { cx, useAuth } from '@sora/client';
import { hasPermission, ROLE_LABELS, type Permission } from '@sora/shared';

const nav: { to: string; label: string; permission?: Permission; end?: boolean }[] = [
  { to: '/', label: 'Beranda', end: true },
  { to: '/orders', label: 'Order', permission: 'orders.read' },
  { to: '/products', label: 'Produk Toko', permission: 'products.read' },
  { to: '/payments', label: 'Pembayaran', permission: 'payments.read' },
  { to: '/shipments', label: 'Batch Kirim', permission: 'orders.read' },
  { to: '/reports', label: 'Laporan Keuangan', permission: 'reports.read', end: true },
  { to: '/reports/weight', label: 'Prediksi vs Berat Asli', permission: 'reports.read' },
  { to: '/expenses', label: 'Pengeluaran', permission: 'reports.read' },
  { to: '/ledger', label: 'Buku Besar', permission: 'ledger.read' },
  { to: '/customers', label: 'Pelanggan', permission: 'customers.read' },
  { to: '/calculator', label: 'Kalkulator Harga', permission: 'pricing.read' },
  { to: '/settings/pricing', label: 'Setting Harga', permission: 'pricing.read' },
  { to: '/settings/cargo', label: 'Setting Kargo' },
  { to: '/settings/general', label: 'Setting Umum', permission: 'settings.edit' },
  { to: '/settings/legal', label: 'Halaman Kebijakan', permission: 'settings.edit' },
  { to: '/users', label: 'Pengguna & Peran', permission: 'users.manage' },
  { to: '/audit', label: 'Audit Log', permission: 'audit.read' },
];

export function AdminLayout() {
  const { user, role, signOut } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const items = nav.filter((n) => !n.permission || hasPermission(role, n.permission));

  const links = (
    <nav className="flex flex-col gap-0.5 p-3" aria-label="Menu admin">
      {items.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.end}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            cx('rounded-lg px-3 py-2 text-sm font-medium', isActive ? 'bg-brand-50 text-brand-800' : 'text-ink-700 hover:bg-ink-100')
          }
        >
          {n.label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen lg:flex">
      <aside className="hidden w-60 flex-none border-r border-ink-100 bg-white lg:block">
        {/* the menu stays in view while long pages scroll */}
        <div className="sticky top-0 flex max-h-screen flex-col">
          <div className="flex h-16 flex-none items-center border-b border-ink-100 px-5 font-extrabold tracking-tight">
            Sora <span className="ml-1 text-brand-700">Admin</span>
          </div>
          <div className="min-h-0 overflow-y-auto">{links}</div>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-ink-100 bg-white/95 px-4 backdrop-blur sm:px-6">
          <button type="button" className="rounded-lg p-2 lg:hidden" aria-label="Menu" onClick={() => setOpen((o) => !o)}>
            <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
          <span className="font-extrabold tracking-tight lg:hidden">
            Sora <span className="text-brand-700">Admin</span>
          </span>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="hidden text-right sm:block">
              <span className="block font-medium text-ink-900">{user?.email}</span>
              <span className="block text-xs text-ink-500">{role ? ROLE_LABELS[role] : ''}</span>
            </span>
            <button
              type="button"
              className="rounded-lg px-3 py-1.5 font-medium text-ink-700 hover:bg-ink-100"
              onClick={async () => {
                await signOut();
                navigate('/login');
              }}
            >
              Keluar
            </button>
          </div>
        </header>
        {open && <div className="border-b border-ink-100 bg-white lg:hidden">{links}</div>}
        <main className="mx-auto max-w-6xl p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
