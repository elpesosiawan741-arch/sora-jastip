import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { track, trackPageView, useConsent } from '../analytics';

/** Sends a page view on every route change, and an event when any WhatsApp link is opened. */
export function AnalyticsTracker() {
  const { pathname } = useLocation();
  const consent = useConsent();

  useEffect(() => trackPageView(pathname), [pathname, consent]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest('a[href^="https://wa.me/"]')) track.whatsappClick();
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  return null;
}
