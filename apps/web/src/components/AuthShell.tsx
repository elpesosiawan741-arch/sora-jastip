import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Logo } from './Logo';

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center bg-gradient-to-b from-brand-50 to-ink-50 px-4 py-10">
      <Link to="/" aria-label="Kembali ke beranda">
        <Logo />
      </Link>
      <div className="mt-8 w-full max-w-md rounded-2xl bg-white p-6 shadow-sm ring-1 ring-ink-100 sm:p-8">
        <h1 className="text-2xl font-bold tracking-tight text-ink-900">{title}</h1>
        {subtitle && <p className="mt-1.5 text-sm text-ink-600">{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </div>
      {footer && <div className="mt-6 text-sm text-ink-600">{footer}</div>}
    </div>
  );
}

/** Only allow in-app redirects after login. */
export function safeNext(raw: string | null, fallback = '/akun/pesanan'): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return fallback;
  return raw;
}
