import { useState } from 'react';
import { Link } from 'react-router';
import { buttonClass, useAuth } from '@sora/client';
import { Logo } from './Logo';
import { useCartCount } from '../store/cart';

const links = [
  { href: '/toko', label: 'Toko' },
  { href: '/#cara-kerja', label: 'Cara Kerja' },
  { href: '/#layanan', label: 'Layanan' },
  { href: '/#pengiriman', label: 'Pengiriman' },
  { href: '/#faq', label: 'FAQ' },
];

export function SiteHeader() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const cartCount = useCartCount();
  const cartLink = (
    <Link to="/keranjang" className="relative rounded-lg p-2 text-ink-700 hover:bg-ink-100" aria-label={`Keranjang, ${cartCount} barang`}>
      <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M3 4h2l2.2 10.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6.2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="9" cy="19" r="1.4" />
        <circle cx="17" cy="19" r="1.4" />
      </svg>
      {cartCount > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-sakura-500 px-1 text-[11px] font-bold text-white">
          {cartCount}
        </span>
      )}
    </Link>
  );
  return (
    <header className="sticky top-0 z-30 border-b border-ink-100 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link to="/" aria-label="Sora Jastip, beranda">
          <Logo />
        </Link>
        <nav className="hidden items-center gap-7 text-sm font-medium text-ink-700 md:flex">
          {links.map((l) => (
            l.href.startsWith('/#') ? (
              <a key={l.href} href={l.href} className="hover:text-brand-700">
                {l.label}
              </a>
            ) : (
              <Link key={l.href} to={l.href} className="hover:text-brand-700">
                {l.label}
              </Link>
            )
          ))}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          {cartLink}
          {user ? (
            <Link to="/akun/pesanan" className={buttonClass('primary')}>
              Pesanan Saya
            </Link>
          ) : (
            <>
              <Link to="/masuk" className={buttonClass('ghost')}>
                Masuk
              </Link>
              <Link to="/daftar" className={buttonClass('primary')}>
                Daftar
              </Link>
            </>
          )}
        </div>
        <div className="flex items-center md:hidden">
          {cartLink}
        <button
          type="button"
          className="rounded-lg p-2 text-ink-700 md:hidden"
          aria-label={open ? 'Tutup menu' : 'Buka menu'}
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
        </button>
        </div>
      </div>
      {open && (
        <div className="border-t border-ink-100 bg-white px-4 pb-4 md:hidden">
          <nav className="flex flex-col py-2 text-base font-medium text-ink-800">
            {links.map((l) => (
              l.href.startsWith('/#') ? (
                <a key={l.href} href={l.href} className="py-2.5" onClick={() => setOpen(false)}>
                  {l.label}
                </a>
              ) : (
                <Link key={l.href} to={l.href} className="py-2.5" onClick={() => setOpen(false)}>
                  {l.label}
                </Link>
              )
            ))}
          </nav>
          <div className="grid grid-cols-2 gap-2">
            {user ? (
              <Link to="/akun/pesanan" className={`${buttonClass('primary')} col-span-2`}>
                Pesanan Saya
              </Link>
            ) : (
              <>
                <Link to="/masuk" className={buttonClass('secondary')}>
                  Masuk
                </Link>
                <Link to="/daftar" className={buttonClass('primary')}>
                  Daftar
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
