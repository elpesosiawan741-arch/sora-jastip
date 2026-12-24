import { Link } from 'react-router';
import { LEGAL_LABELS, LEGAL_PAGES, LEGAL_SLUGS, whatsappLink } from '@sora/shared';
import { analyticsConfigured, resetConsent } from '../analytics';
import { usePublicSettings } from '../usePublicSettings';
import { Logo } from './Logo';

export function SiteFooter() {
  const settings = usePublicSettings();
  return (
    <footer className="bg-brand-950 text-brand-100">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-3">
        <div>
          <Logo light />
          <p className="mt-3 max-w-xs text-sm text-brand-200">Jasa titip belanja dari Jepang ke Indonesia. Belanja di Jepang, terima di Indonesia.</p>
        </div>
        <div className="text-sm">
          <p className="font-semibold text-white">Layanan</p>
          <ul className="mt-3 space-y-2">
            <li><a href="/#cara-kerja" className="hover:text-white">Cara kerja</a></li>
            <li><a href="/#pengiriman" className="hover:text-white">Info pengiriman</a></li>
            <li><a href="/#faq" className="hover:text-white">FAQ</a></li>
            {LEGAL_PAGES.map((p) => (
              <li key={p}><Link to={`/kebijakan/${LEGAL_SLUGS[p]}`} className="hover:text-white">{LEGAL_LABELS[p]}</Link></li>
            ))}
            {analyticsConfigured && (
              <li><button type="button" onClick={resetConsent} className="hover:text-white">Pengaturan cookie</button></li>
            )}
          </ul>
        </div>
        <div className="text-sm">
          <p className="font-semibold text-white">Kontak</p>
          <ul className="mt-3 space-y-2">
            {settings?.whatsappNumber && (
              <li>
                <a href={whatsappLink(settings.whatsappNumber, 'Halo Sora Jastip, saya mau tanya.')} target="_blank" rel="noopener noreferrer" className="hover:text-white">
                  WhatsApp +{settings.whatsappNumber}
                </a>
              </li>
            )}
            {settings?.supportEmail && (
              <li>
                <a href={`mailto:${settings.supportEmail}`} className="hover:text-white">
                  {settings.supportEmail}
                </a>
              </li>
            )}
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-5 text-center text-xs text-brand-300">© {new Date().getFullYear()} Sora Jastip</div>
    </footer>
  );
}
