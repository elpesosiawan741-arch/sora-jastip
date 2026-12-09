import { Link } from 'react-router';
import { buttonClass } from '@sora/client';

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
      <p className="text-sm font-semibold text-brand-700">404</p>
      <h1 className="mt-2 text-2xl font-bold">Halaman tidak ditemukan</h1>
      <Link to="/" className={`${buttonClass('primary')} mt-6`}>
        Kembali ke beranda
      </Link>
    </div>
  );
}
