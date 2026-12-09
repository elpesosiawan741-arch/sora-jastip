import { WhatsAppIcon } from '@sora/client';
import { whatsappLink } from '@sora/shared';
import { usePublicSettings } from '../usePublicSettings';

export function WhatsAppFloat({ message = 'Halo Sora Jastip, saya mau tanya.' }: { message?: string }) {
  const settings = usePublicSettings();
  if (!settings?.whatsappNumber) return null;
  return (
    <a
      href={whatsappLink(settings.whatsappNumber, message)}
      target="_blank"
      rel="noopener noreferrer"
      className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-[#1f9d55] px-4 py-3 text-sm font-semibold text-white shadow-lg hover:bg-[#188046]"
      aria-label="Chat WhatsApp Sora Jastip"
    >
      <WhatsAppIcon className="h-5 w-5" />
      <span className="hidden sm:inline">Chat WhatsApp</span>
    </a>
  );
}
