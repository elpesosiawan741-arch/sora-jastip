import { cx, WhatsAppIcon } from '@sora/client';
import { whatsappLink } from '@sora/shared';
import { usePublicSettings } from '../usePublicSettings';

/** `raised` moves the button above a bar at the bottom of the screen on phones. */
export function WhatsAppFloat({ message = 'Halo Sora Jastip, saya mau tanya.', raised = false }: { message?: string; raised?: boolean }) {
  const settings = usePublicSettings();
  if (!settings?.whatsappNumber) return null;
  return (
    <a
      href={whatsappLink(settings.whatsappNumber, message)}
      target="_blank"
      rel="noopener noreferrer"
      className={cx(
        'fixed right-5 z-40 inline-flex items-center gap-2 rounded-full bg-[#1f9d55] px-4 py-3 text-sm font-semibold text-white shadow-lg transition-[bottom] hover:bg-[#188046]',
        raised ? 'bottom-24 lg:bottom-5' : 'bottom-5',
      )}
      aria-label="Chat WhatsApp Sora Jastip"
    >
      <WhatsAppIcon className="h-5 w-5" />
      <span className="hidden sm:inline">Chat WhatsApp</span>
    </a>
  );
}
