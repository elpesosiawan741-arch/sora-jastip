/**
 * Staff-only product import: reads a marketplace page (or the Rakuten API) and returns the facts we can find.
 * Safety: page URLs must be on the import allowlist (IMPORT_ALLOWED_DOMAINS); every hop of a redirect and every
 * image host must resolve to a public address; bodies are size-capped and time-limited.
 */
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { importHostAllowed } from '@sora/shared';

/** One colour/size of a product as the store lists it. */
export interface FetchedVariant {
  /** Store's id for it (Amazon ASIN, SKU), used as our variant id when it fits. */
  key: string;
  /** One value per option name, e.g. ["ブラック", "M"]. */
  options: string[];
  priceJpy: number | null;
  imageUrls: string[];
  available: boolean | null;
  /** The variant's own product details text (weight, size), when the bookmark read its page. */
  specText?: string;
}

export interface FetchedVariants {
  optionNames: string[];
  /** Variants on the page when only some were read. */
  total?: number;
  items: FetchedVariant[];
}

export interface FetchedProduct {
  /** Name as the store writes it (often Japanese). */
  name: string;
  description: string;
  priceJpy: number | null;
  imageUrls: string[];
  storeName: string;
  available: boolean | null;
  /** True when the store says shipping is included (Rakuten 送料込). */
  shippingIncluded: boolean | null;
  /** 'rakuten_api' | 'page' */
  via: string;
  /** Colours/sizes found on the page (schema.org ProductGroup, or read by the bookmark), else null. */
  variants?: FetchedVariants | null;
  /** What the page looked like when read (to tell a blocked/empty page from a parsing gap). */
  pageInfo?: { bytes: number; title: string };
}

export interface FetchedImage {
  data: Buffer;
  contentType: string;
}

export interface ProductFetcher {
  page(url: string): Promise<FetchedProduct>;
  image(url: string): Promise<FetchedImage>;
}

const PAGE_LIMIT = 3 * 1024 * 1024;
const IMAGE_LIMIT = 8 * 1024 * 1024;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export class FetchError extends Error {}

function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number) as [number, number];
    return (
      a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith('::ffff:')) return isPrivateAddress(v6.slice(7));
  return v6 === '::' || v6 === '::1' || v6.startsWith('fc') || v6.startsWith('fd') || v6.startsWith('fe8') || v6.startsWith('fe9') ||
    v6.startsWith('fea') || v6.startsWith('feb') || v6.startsWith('ff');
}

async function assertPublicHost(hostname: string) {
  if (isIP(hostname)) throw new FetchError('Alamat IP tidak didukung');
  const addrs = await lookup(hostname, { all: true }).catch(() => []);
  if (addrs.length === 0) throw new FetchError(`Host ${hostname} tidak ditemukan`);
  if (addrs.some((a) => isPrivateAddress(a.address))) throw new FetchError('Host tidak diizinkan');
}

async function readCapped(res: Response, limit: number): Promise<Buffer> {
  const reader = res.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new FetchError('File terlalu besar');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** GET with manual redirects; `allowHost` decides each hop. */
async function safeGet(url: string, allowHost: (host: string) => boolean, accept: string): Promise<Response> {
  let current = new URL(url);
  for (let hop = 0; hop < 5; hop++) {
    if (current.protocol !== 'https:' && current.protocol !== 'http:') throw new FetchError('Protokol tidak didukung');
    if (current.username || current.password || current.port) throw new FetchError('URL tidak didukung');
    if (!allowHost(current.hostname)) throw new FetchError(`Host ${current.hostname} tidak diizinkan`);
    await assertPublicHost(current.hostname);
    const res = await fetch(current, {
      redirect: 'manual',
      headers: { 'User-Agent': UA, Accept: accept, 'Accept-Language': 'ja,en;q=0.8' },
      signal: AbortSignal.timeout(12_000),
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      current = new URL(res.headers.get('location')!, current);
      continue;
    }
    if (!res.ok) throw new FetchError(`Toko membalas HTTP ${res.status}`);
    return res;
  }
  throw new FetchError('Terlalu banyak pengalihan (redirect)');
}

function decode(buf: Buffer, contentType: string): string {
  const fromHeader = /charset=([\w-]+)/i.exec(contentType)?.[1];
  const head = buf.subarray(0, 4096).toString('latin1');
  const fromMeta = /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1];
  const charset = (fromHeader || fromMeta || 'utf-8').toLowerCase();
  try {
    return new TextDecoder(charset).decode(buf);
  } catch {
    return new TextDecoder('utf-8').decode(buf);
  }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
function unescapeHtml(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z0-9#]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

function metaValues(html: string, key: string): string[] {
  const out: string[] = [];
  const re = /<meta\s+[^>]*>/gi;
  for (const m of html.match(re) ?? []) {
    const name = /(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i.exec(m)?.[1]?.toLowerCase();
    if (name !== key) continue;
    const content = /content\s*=\s*"([^"]*)"|content\s*=\s*'([^']*)'/i.exec(m);
    const v = content?.[1] ?? content?.[2];
    if (v) out.push(unescapeHtml(v).trim());
  }
  return out;
}

function toPrice(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(String(v).replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

export function findJsonLdProduct(html: string): Record<string, any> | null {
  const scripts = html.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) ?? [];
  const visit = (node: any): Record<string, any> | null => {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) {
      for (const n of node) {
        const r = visit(n);
        if (r) return r;
      }
      return null;
    }
    const type = node['@type'];
    const types: unknown[] = Array.isArray(type) ? type : [type];
    if (types.includes('Product') || types.includes('ProductGroup')) return node;
    return visit(node['@graph']) ?? null;
  };
  for (const s of scripts) {
    const body = s.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '').trim();
    try {
      const r = visit(JSON.parse(body));
      if (r) return r;
    } catch {
      /* malformed JSON-LD: ignore */
    }
  }
  return null;
}

function imageList(v: unknown): string[] {
  if (!v) return [];
  if (typeof v === 'string') return [v];
  if (Array.isArray(v)) return v.flatMap(imageList);
  if (typeof v === 'object' && v && 'url' in v) return imageList((v as { url: unknown }).url);
  return [];
}

const VARIES_BY_LABELS: Record<string, string> = { color: 'Warna', size: 'Ukuran', material: 'Bahan', pattern: 'Motif', suggestedage: 'Usia', suggestedgender: 'Gender' };

function ldText(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v).trim();
  if (Array.isArray(v)) return ldText(v[0]);
  if (typeof v === 'object' && 'name' in v) return ldText((v as { name: unknown }).name);
  return '';
}

function ldOffer(node: Record<string, any> | null | undefined): Record<string, any> | null {
  if (!node) return null;
  return (Array.isArray(node.offers) ? node.offers[0] : node.offers) ?? null;
}

/** schema.org ProductGroup → variants (each hasVariant Product with its own photo, price and stock). */
export function jsonLdVariants(ld: Record<string, any> | null, pageUrl: string): FetchedVariants | null {
  const list = ld && Array.isArray(ld.hasVariant) ? (ld.hasVariant as Record<string, any>[]).filter((v) => v && typeof v === 'object') : [];
  if (list.length < 2) return null;
  const keys = (Array.isArray(ld!.variesBy) ? ld!.variesBy : ld!.variesBy ? [ld!.variesBy] : [])
    .map((k: unknown) => String(k).replace(/^https?:\/\/schema\.org\//i, '').trim())
    .filter((k: string) => k && list.every((v) => ldText(v[k])));
  const items: FetchedVariant[] = [];
  list.forEach((v, i) => {
    const options = keys.length ? keys.map((k: string) => ldText(v[k])) : [ldText(v.name) || `Varian ${i + 1}`];
    const offer = ldOffer(v);
    const currency = String(offer?.priceCurrency ?? '').toUpperCase();
    const availability = String(offer?.availability ?? '');
    items.push({
      key: ldText(v.sku) || ldText(v.productID) || `v${i + 1}`,
      options: options.map((o: string) => o.slice(0, 120)),
      priceJpy: !currency || currency === 'JPY' ? toPrice(offer?.price ?? offer?.lowPrice) : null,
      imageUrls: imageList(v.image)
        .map((src) => {
          try {
            return new URL(src, pageUrl).toString();
          } catch {
            return '';
          }
        })
        .filter((u) => u.startsWith('https://'))
        .slice(0, 8),
      available: availability ? /InStock|PreOrder|LimitedAvailability/i.test(availability) : null,
    });
  });
  return { optionNames: keys.length ? keys.map((k: string) => VARIES_BY_LABELS[k.toLowerCase()] ?? k) : ['Varian'], items };
}

/** Rakuten titles end with the seller: "【楽天市場】…：Joshin web 家電とPCの大型専門店". og:site_name is just 楽天市場. */
function rakutenShopName(title: string, pageUrl: string): string | null {
  let host = '';
  try {
    host = new URL(pageUrl).hostname;
  } catch {
    return null;
  }
  if (!/(^|\.)rakuten\.co\.jp$/.test(host)) return null;
  const m = /：\s*([^：]{2,60})\s*$/.exec(title);
  return m ? m[1]!.trim() : null;
}

function cleanRakutenName(name: string, shop: string | null): string {
  if (!shop) return name;
  return name.replace(/^\s*【楽天市場】\s*/, '').replace(new RegExp(`：\\s*${shop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`), '');
}

/** Extracts product facts from HTML: JSON-LD Product first, then Open Graph / meta tags. */
export function parseProductHtml(html: string, pageUrl: string): Omit<FetchedProduct, 'via'> {
  const ld = findJsonLdProduct(html);
  const variants = jsonLdVariants(ld, pageUrl);
  const firstVariant = Array.isArray(ld?.hasVariant) ? ld!.hasVariant[0] : null;
  const offers = ldOffer(ld) ?? ldOffer(firstVariant);
  const offerPrice = offers ? toPrice(offers.price ?? offers.lowPrice) : null;
  const currency = (offers?.priceCurrency as string | undefined)?.toUpperCase();
  const title = unescapeHtml(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.trim() ?? '');
  const metaPriceCurrency = metaValues(html, 'product:price:currency')[0]?.toUpperCase() ?? metaValues(html, 'og:price:currency')[0]?.toUpperCase();
  const metaPrice = toPrice(metaValues(html, 'product:price:amount')[0] ?? metaValues(html, 'og:price:amount')[0]);
  const priceJpy =
    offerPrice != null && (!currency || currency === 'JPY') ? offerPrice : metaPrice != null && (!metaPriceCurrency || metaPriceCurrency === 'JPY') ? metaPrice : null;
  const images = [...imageList(ld?.image ?? firstVariant?.image), ...metaValues(html, 'og:image'), ...metaValues(html, 'twitter:image')]
    .map((src) => {
      try {
        return new URL(src, pageUrl).toString();
      } catch {
        return '';
      }
    })
    .filter((u) => u.startsWith('https://') || u.startsWith('http://'));
  const availability = String(offers?.availability ?? '');
  return {
    name: cleanRakutenName(String(ld?.name ?? metaValues(html, 'og:title')[0] ?? title), rakutenShopName(title, pageUrl)).slice(0, 300).trim(),
    description: String(ld?.description ?? metaValues(html, 'og:description')[0] ?? metaValues(html, 'description')[0] ?? '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .slice(0, 4000)
      .trim(),
    priceJpy,
    imageUrls: [...new Set(images)].slice(0, 8),
    storeName: String(rakutenShopName(title, pageUrl) ?? ld?.brand?.name ?? ld?.seller?.name ?? metaValues(html, 'og:site_name')[0] ?? '').slice(0, 100),
    available: availability ? /InStock|PreOrder|LimitedAvailability/i.test(availability) : null,
    shippingIncluded: null,
    variants,
  };
}

/** item.rakuten.co.jp/{shop}/{item}/ → "shop:item" */
export function rakutenItemCode(url: string): string | null {
  const u = new URL(url);
  if (u.hostname !== 'item.rakuten.co.jp') return null;
  const [shop, item] = u.pathname.split('/').filter(Boolean);
  return shop && item ? `${shop}:${item}` : null;
}

async function rakutenApi(url: string): Promise<FetchedProduct | null> {
  const appId = process.env.RAKUTEN_APP_ID;
  const accessKey = process.env.RAKUTEN_ACCESS_KEY;
  const code = rakutenItemCode(url);
  if (!appId || !accessKey || !code) return null;
  const api = new URL('https://openapi.rakuten.co.jp/ichibams/api/IchibaItem/Search/20260701');
  api.searchParams.set('applicationId', appId);
  api.searchParams.set('accessKey', accessKey);
  api.searchParams.set('itemCode', code);
  api.searchParams.set('formatVersion', '2');
  const res = await fetch(api, { signal: AbortSignal.timeout(12_000) });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const hint = res.status === 400 || res.status === 401 || res.status === 403 ? ' (cek RAKUTEN_APP_ID / RAKUTEN_ACCESS_KEY dan domain yang didaftarkan)' : '';
    throw new FetchError(`API Rakuten membalas HTTP ${res.status}${hint}${body ? `: ${body.slice(0, 120)}` : ''}`);
  }
  const json = (await res.json()) as { items?: Record<string, any>[] };
  const it = json.items?.[0];
  if (!it) return null;
  const imgs = [...(it.mediumImageUrls ?? []), ...(it.smallImageUrls ?? [])]
    .map((x: unknown) => (typeof x === 'string' ? x : ((x as { imageUrl?: string })?.imageUrl ?? '')))
    .filter(Boolean)
    .map((s: string) => s.replace(/\?_ex=\d+x\d+/, '?_ex=600x600'));
  return {
    name: String(it.itemName ?? '').slice(0, 300),
    description: String(it.itemCaption ?? '').slice(0, 4000),
    priceJpy: toPrice(it.itemPrice),
    imageUrls: [...new Set(imgs)].slice(0, 8),
    storeName: String(it.shopName ?? 'Rakuten'),
    available: it.availability === undefined ? null : Number(it.availability) === 1,
    shippingIncluded: it.postageFlag === undefined ? null : Number(it.postageFlag) === 0,
    via: 'rakuten_api',
  };
}

export const liveFetcher: ProductFetcher = {
  async page(url) {
    // With Rakuten keys set, an API failure is reported as is: the page fallback is blocked for servers anyway.
    const viaApi = await rakutenApi(url).catch((e) => {
      throw e instanceof FetchError ? e : new FetchError('API Rakuten tidak bisa dihubungi');
    });
    if (viaApi) return viaApi;
    const res = await safeGet(url, importHostAllowed, 'text/html,application/xhtml+xml');
    const buf = await readCapped(res, PAGE_LIMIT);
    const html = decode(buf, res.headers.get('content-type') ?? '');
    const title = unescapeHtml(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.trim() ?? '').slice(0, 120);
    return { ...parseProductHtml(html, url), via: 'page', pageInfo: { bytes: buf.length, title } };
  },
  async image(url) {
    const res = await safeGet(url, () => true, 'image/avif,image/webp,image/png,image/jpeg,*/*;q=0.5');
    const contentType = (res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
    if (!/^image\/(jpeg|png|webp|gif)$/.test(contentType)) throw new FetchError('Bukan file gambar');
    return { data: await readCapped(res, IMAGE_LIMIT), contentType };
  },
};

let fetcher: ProductFetcher = liveFetcher;
export const productFetcher = () => fetcher;
/** Tests swap in a fake so CI never calls real stores. */
export function setProductFetcher(f: ProductFetcher | null) {
  fetcher = f ?? liveFetcher;
}
