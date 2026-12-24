/**
 * Visit tracking for the customer website: Google Analytics 4 and, optionally, Meta Pixel.
 *
 * - Off unless VITE_GA_MEASUREMENT_ID / VITE_META_PIXEL_ID is set at build time.
 * - No third-party script is loaded, and nothing is sent, before the visitor agrees in ConsentBanner.
 * - Never pass names, contact details, order numbers or notes to these functions.
 */
import { useSyncExternalStore } from 'react';

type Tracker = ((...args: unknown[]) => void) & Record<string, unknown>;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    fbq?: Tracker;
    _fbq?: Tracker;
  }
}

function validId(value: unknown, pattern: RegExp): string | null {
  const id = typeof value === 'string' ? value.trim() : '';
  return pattern.test(id) ? id : null;
}

export const GA_ID = validId(import.meta.env.VITE_GA_MEASUREMENT_ID, /^G-[A-Z0-9]+$/);
export const META_PIXEL_ID = validId(import.meta.env.VITE_META_PIXEL_ID, /^\d{5,20}$/);
export const analyticsConfigured = !!(GA_ID || META_PIXEL_ID);

// ---- consent ----

export type Consent = 'granted' | 'denied';
/** Raise the version whenever a tool is added, so visitors are asked again. v1 = Google Analytics only, v2 = plus Meta Pixel. */
const CONSENT_KEY = 'sora.analytics-consent.v2';
const listeners = new Set<() => void>();
let consent: Consent | null = readConsent();

function readConsent(): Consent | null {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === 'granted' || v === 'denied' ? v : null;
  } catch {
    return null;
  }
}

function storeConsent(value: Consent | null) {
  consent = value;
  try {
    if (value) localStorage.setItem(CONSENT_KEY, value);
    else localStorage.removeItem(CONSENT_KEY);
  } catch {
    // storage blocked: the choice lasts until the page is closed
  }
  listeners.forEach((l) => l());
}

export function useConsent(): Consent | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => consent,
  );
}

export function setConsent(value: Consent) {
  storeConsent(value);
}

/** Forget the choice so the banner asks again. Reloads when scripts are already running, because they cannot be unloaded. */
export function resetConsent() {
  const wasRunning = started;
  storeConsent(null);
  if (!wasRunning) return;
  const domain = location.hostname.replace(/^www\./, '');
  for (const name of document.cookie.split(';').map((c) => c.split('=')[0]!.trim())) {
    if (!/^(_ga|_fbp|_fbc)/.test(name)) continue;
    document.cookie = `${name}=; path=/; max-age=0`;
    document.cookie = `${name}=; path=/; max-age=0; domain=.${domain}`;
  }
  location.reload();
}

// ---- page addresses ----

const CAMPAIGN_PARAM = /^(utm_[a-z_]+|gclid|gbraid|wbraid|fbclid)$/;

/** Campaign parameters of the address the visitor arrived on; other query values are never sent. */
const landingCampaign = (() => {
  const kept = new URLSearchParams();
  new URLSearchParams(location.search).forEach((v, k) => {
    if (CAMPAIGN_PARAM.test(k)) kept.set(k, v);
  });
  return kept.toString();
})();

/** Order pages are reported as one page, so order ids stay out of the reports. */
const reportedPath = (path: string) => path.replace(/^(\/akun\/pesanan)\/[^/]+.*$/, '$1/detail');

/**
 * Meta reads the real address and referrer by itself, so it gets nothing while either carries an order id
 * (order pages, and the login page when it returns to one).
 */
const hasOrderId = (url: string) => /\/akun\/pesanan\/[^/?#&]/.test(url.replace(/%2F/gi, '/'));
const metaAllowed = () => !hasOrderId(location.href) && !hasOrderId(document.referrer);

// ---- loading and sending ----

let started = false;

function loadScript(src: string) {
  const s = document.createElement('script');
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

function startGoogle(id: string, page: Record<string, string>) {
  window.dataLayer = window.dataLayer ?? [];
  // gtag.js only accepts the `arguments` object, not an array
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  window.gtag('js', new Date());
  // set before config, so GA's automatic events use the cleaned address too
  window.gtag('set', page);
  window.gtag('config', id, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
  loadScript(`https://www.googletagmanager.com/gtag/js?id=${id}`);
}

function startMeta(id: string) {
  const queue: unknown[] = [];
  const fbq = function (...args: unknown[]) {
    const call = fbq.callMethod as ((...a: unknown[]) => void) | undefined;
    if (call) call.apply(fbq, args);
    else queue.push(args);
  } as Tracker;
  Object.assign(fbq, { push: fbq, loaded: true, version: '2.0', queue, disablePushState: true });
  window.fbq = fbq;
  window._fbq = fbq;
  // no automatic collection of button texts and page metadata
  fbq('set', 'autoConfig', false, id);
  fbq('init', id);
  loadScript('https://connect.facebook.net/en_US/fbevents.js');
}

/** Record one page view. Called on every route change once the visitor has agreed. */
export function trackPageView(path: string) {
  if (!analyticsConfigured || consent !== 'granted') return;
  const reported = reportedPath(path);
  // the first page view carries the campaign the visitor came from, even if they agreed a few pages later
  const query = !started && landingCampaign ? `?${landingCampaign}` : '';
  const page = { page_location: `${location.origin}${reported}${query}`, page_title: reported, ...(hasOrderId(document.referrer) ? { page_referrer: location.origin } : {}) };
  if (!started) {
    started = true;
    if (GA_ID) startGoogle(GA_ID, page);
    if (META_PIXEL_ID) startMeta(META_PIXEL_ID);
  } else window.gtag?.('set', page);
  window.gtag?.('event', 'page_view', page);
  if (metaAllowed()) window.fbq?.('track', 'PageView');
}

function send(gaEvent: string, metaEvent: string, ga: Record<string, unknown> = {}, meta: Record<string, unknown> = {}) {
  if (!started || consent !== 'granted') return;
  window.gtag?.('event', gaEvent, ga);
  if (metaAllowed()) window.fbq?.('track', metaEvent, meta);
}

export const track = {
  signUp: () => send('sign_up', 'CompleteRegistration', { method: 'email' }),
  requestSubmitted: (itemCount: number) => send('request_submitted', 'Lead', { item_count: itemCount }),
  addToCart: (p: { id: string; name: string; variant: string; priceIdr: number; quantity: number }) => {
    const value = p.priceIdr * p.quantity;
    send(
      'add_to_cart',
      'AddToCart',
      { currency: 'IDR', value, items: [{ item_id: p.id, item_name: p.name, item_variant: p.variant || undefined, price: p.priceIdr, quantity: p.quantity }] },
      { currency: 'IDR', value, content_type: 'product', content_ids: [p.id] },
    );
  },
  /** Store checkout done, still waiting for payment. Not reported as a purchase, so unpaid orders never look like sales. */
  orderPlaced: (totalIdr: number) => send('order_placed', 'InitiateCheckout', { currency: 'IDR', value: totalIdr }, { currency: 'IDR', value: totalIdr }),
  whatsappClick: () => send('whatsapp_click', 'Contact'),
};
