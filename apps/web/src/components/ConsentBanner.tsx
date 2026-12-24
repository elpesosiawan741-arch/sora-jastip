import { Link } from 'react-router';
import { Button } from '@sora/client';
import { LEGAL_SLUGS } from '@sora/shared';
import { META_PIXEL_ID, analyticsConfigured, setConsent, useConsent } from '../analytics';

export function ConsentBanner() {
  const consent = useConsent();
  if (!analyticsConfigured || consent) return null;
  return (
    <section aria-label="Izin cookie" className="fixed inset-x-0 bottom-0 z-50 border-t border-ink-200 bg-white px-4 py-4 shadow-lg sm:px-6">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm leading-relaxed text-ink-700">
          Bolehkah kami memakai cookie untuk menghitung kunjungan{META_PIXEL_ID ? ' dan mengukur iklan' : ''}? Website tetap berfungsi penuh bila Anda menolak.{' '}
          <Link to={`/kebijakan/${LEGAL_SLUGS.privacy}`} className="font-medium text-brand-700 underline">
            Kebijakan privasi
          </Link>
        </p>
        <div className="flex flex-none gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => setConsent('denied')}>
            Tolak
          </Button>
          <Button className="flex-1" onClick={() => setConsent('granted')}>
            Setuju
          </Button>
        </div>
      </div>
    </section>
  );
}
