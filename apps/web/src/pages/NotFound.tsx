import { Link } from 'react-router';
import { buttonClass } from '@sora/client';
import { Bag } from '../components/Bag';
import { SiteHeader } from '../components/SiteHeader';
import { SiteFooter } from '../components/SiteFooter';

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col bg-washi">
      <SiteHeader />
      <main className="flex flex-1 flex-col items-center justify-center bg-kinari px-4 py-20 text-center">
        <Bag className="h-32" />
        <h1 className="mt-6 text-4xl font-bold leading-tight text-ink-900 sm:text-5xl">Halaman tidak ditemukan</h1>
        <p className="mt-3 text-ink-700">Mungkin alamatnya salah ketik, atau halamannya sudah dipindah.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link to="/" className={buttonClass('primary', 'lg')}>
            Ke beranda
          </Link>
          <Link to="/toko" className={buttonClass('secondary', 'lg')}>
            Lihat Toko
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
