import { useEffect, useState } from 'react';
import { api } from '@sora/client';

export interface PublicSettings {
  businessName: string;
  whatsappNumber: string;
  supportEmail: string;
  paymentMethods: { id: string; label: string; type: string; accountName: string; accountNumber: string; instructions: string }[];
}

let cache: PublicSettings | null = null;

export function usePublicSettings() {
  const [settings, setSettings] = useState<PublicSettings | null>(cache);
  useEffect(() => {
    if (cache) return;
    api<PublicSettings>('/public/settings', { auth: false })
      .then((s) => {
        cache = s;
        setSettings(s);
      })
      .catch(() => setSettings(null));
  }, []);
  return settings;
}
