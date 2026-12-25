import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ShopScene } from './journey/scenes';
import { Logo } from './Logo';

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="min-h-screen bg-washi lg:grid lg:grid-cols-[5fr_6fr]">
      <aside className="relative hidden overflow-hidden bg-kinari lg:block" aria-hidden="true">
        <div className="sticky top-0 flex h-screen flex-col justify-between">
          <p className="max-w-md px-10 pt-28 font-serif text-4xl font-bold leading-tight text-ink-900 xl:px-14 xl:text-5xl">Belanja di Jepang, terima di Indonesia.</p>
          <div className="mx-auto w-full max-w-xl [&>svg]:-mb-[18%] [&>svg]:-mt-[25%] [&>svg]:w-full [&>svg]:overflow-visible">
            <ShopScene />
          </div>
        </div>
      </aside>
      <div className="flex min-h-screen flex-col px-5 pb-12 pt-5 sm:px-10 lg:pt-8">
        <Link to="/" className="self-start" aria-label="Kembali ke beranda">
          <Logo />
        </Link>
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col pt-12 sm:pt-16 lg:justify-center lg:pt-8">
          <h1 className="text-4xl font-bold leading-tight text-ink-900 sm:text-5xl">{title}</h1>
          {subtitle && <p className="mt-3 text-ink-700">{subtitle}</p>}
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-8 text-ink-700">{footer}</div>}
        </main>
      </div>
    </div>
  );
}

/** Only allow in-app redirects after login. */
export function safeNext(raw: string | null, fallback = '/akun/pesanan'): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return fallback;
  return raw;
}
