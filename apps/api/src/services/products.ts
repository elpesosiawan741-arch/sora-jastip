/**
 * Storefront products: admin import/edit/publish, public catalog, cart quote and checkout.
 * Product documents hold internal data (JPY price, source link, notes), so browsers never read them directly:
 * the public endpoints below return only customer-safe fields with prices computed from current settings.
 */
import { randomUUID } from 'node:crypto';
import { FieldValue, Timestamp, type DocumentSnapshot } from 'firebase-admin/firestore';
import {
  productSlug,
  SHOP_CATEGORIES,
  storeQuote,
  storeUnitPrice,
  TRACKED_PRODUCT_FIELDS,
  type CargoSettings,
  type CartLine,
  type FieldSource,
  type OrderStatus,
  type PricingSettings,
  type ProductListingStatus,
  type ProductVariant,
  type ShopCategory,
  type StoreProductCard,
  type StoreProductDetail,
  type StoreQuoteView,
  type productUpdateSchema,
  type ProductCapture,
  storeBillableKg,
  describeWeightRule,
  hematRules,
  type ShippingMode,
  variantDimensions,
  variantDisplayLabel,
  variantOptionProblems,
  MAX_VARIANT_PHOTOS,
  MAX_VARIANTS,
  type storeCheckoutSchema,
  parseProductSpecs,
  type ProductSpecs,
} from '@sora/shared';
import type { z } from 'zod';
import { db, storageBucket } from '../firebase';
import { badRequest, conflict, forbidden, HttpError, notFound } from '../http';
import type { AuthUser } from '../middleware/auth';
import { writeAudit } from './audit';
import { guessMarketplace, nextOrderNo } from './orders';
import { AI_IMAGE_TYPES, getProductAi, type ProductAiResult } from './productAi';
import { FetchError, findJsonLdProduct, parseProductHtml, productFetcher, rakutenItemCode, type FetchedImage, type FetchedProduct, type FetchedVariants } from './productFetch';
import { customerView } from './quotations';
import { toJson } from './serialize';
import { getCargo, getGeneral, getPricing } from './settings';

type ProductUpdate = z.output<typeof productUpdateSchema>;
type Checkout = z.output<typeof storeCheckoutSchema>;

export interface ProductDoc {
  name: string;
  originalName: string;
  slug: string;
  description: string;
  shopCategory: ShopCategory;
  category: string;
  storeName: string;
  sourceUrl: string | null;
  sourceType: 'online' | 'offline';
  domesticShippingJpy: number;
  imagePaths: string[];
  /** Option group names ("Warna", "Ukuran"); missing on products saved before options existed. */
  optionNames?: string[];
  variants: ProductVariant[];
  adminNotes: string;
  featured: boolean;
  /** Can ship Hemat (unboxed and repacked). Missing on products saved before Hemat = false. */
  allowHemat?: boolean;
  status: ProductListingStatus;
  fieldSources: Partial<Record<(typeof TRACKED_PRODUCT_FIELDS)[number], FieldSource>>;
  ai: (Pick<ProductAiResult, 'prohibitedRisk' | 'prohibitedNote' | 'confidence' | 'notes'> & { model: string }) | null;
  importId: string | null;
  importNotes: string[];
  lastCheckedAt: Timestamp | FieldValue | null;
  publishedAt: Timestamp | FieldValue | null;
  createdAt: Timestamp | FieldValue;
  updatedAt: Timestamp | FieldValue;
  createdBy: string;
  updatedBy: string;
}

const products = () => db().collection('products');

/** Products saved before options and variant photos existed lack those fields: fill them in on read. */
function normalized(p: ProductDoc): ProductDoc & { optionNames: string[] } {
  return {
    ...p,
    optionNames: p.optionNames ?? [],
    variants: (p.variants ?? []).map((v) => ({ ...v, options: v.options ?? [], imagePaths: v.imagePaths ?? [] })),
  };
}

/** All photos a product uses: its own plus every variant's. */
function allPhotoPaths(p: Pick<ProductDoc, 'imagePaths' | 'variants'>): string[] {
  return [...new Set([...(p.imagePaths ?? []), ...(p.variants ?? []).flatMap((v) => v.imagePaths ?? [])])];
}
const clampKg = (n: number) => Math.min(100, Math.max(0.01, Math.round(n * 100) / 100));
const clampCm = (n: number) => Math.min(300, Math.max(1, Math.round(n * 10) / 10));
/** AI package size → variant fields; all null when AI gave none or nonsense. */
function aiSize(d: { lengthCm: number; widthCm: number; heightCm: number } | null | undefined) {
  if (!d || !(d.lengthCm > 0 && d.widthCm > 0 && d.heightCm > 0)) return { lengthCm: null, widthCm: null, heightCm: null };
  return { lengthCm: clampCm(d.lengthCm), widthCm: clampCm(d.widthCm), heightCm: clampCm(d.heightCm) };
}

type VariantSize = ReturnType<typeof aiSize>;
const volume = (s: VariantSize) => (s.lengthCm ?? 0) * (s.widthCm ?? 0) * (s.heightCm ?? 0);
/** Store figures are rounded up, never down: cargo bills on what the scale says. */
const pageKg = (n: number) => Math.min(100, Math.max(0.01, Math.ceil(n * 100 - 1e-9) / 100));

type Origin = 'package' | 'item' | 'ai' | null;
/**
 * Weight and size for one variant: the store's own product details first (package figures as they are), AI only for
 * what is missing. Item-only figures (without packaging) are a lower bound: the AI estimate wins when it is larger.
 */
function shippingFor(specs: ProductSpecs, aiKg: number, ai: VariantSize) {
  let weightKg = aiKg;
  let weightFrom: Origin = aiKg ? 'ai' : null;
  if (specs.packageWeightKg) {
    weightKg = pageKg(specs.packageWeightKg);
    weightFrom = 'package';
  } else if (specs.itemWeightKg && pageKg(specs.itemWeightKg) >= aiKg) {
    weightKg = pageKg(specs.itemWeightKg);
    weightFrom = 'item';
  }
  let size = ai;
  let sizeFrom: Origin = ai.lengthCm ? 'ai' : null;
  if (specs.packageSizeCm) {
    size = aiSize(specs.packageSizeCm);
    sizeFrom = 'package';
  } else if (specs.itemSizeCm && volume(aiSize(specs.itemSizeCm)) >= volume(ai)) {
    size = aiSize(specs.itemSizeCm);
    sizeFrom = 'item';
  }
  return { weightKg, weightFrom, size, sizeFrom };
}

/** Product-level source tag and an admin note on where weight/size came from. */
function shippingSummary(rows: { weightFrom: Origin; sizeFrom: Origin }[]) {
  const src: ProductDoc['fieldSources'] = {};
  const tag = (froms: Origin[]): FieldSource | undefined =>
    froms.every((f) => f === 'package' || f === 'item') ? 'marketplace' : froms.some((f) => f) ? 'ai' : undefined;
  const w = tag(rows.map((r) => r.weightFrom));
  const z = tag(rows.map((r) => r.sizeFrom));
  if (w) src.weightKg = w;
  if (z) src.sizeCm = z;
  const count = (key: 'weightFrom' | 'sizeFrom', f: Origin) => rows.filter((r) => r[key] === f).length;
  const part = (what: string, key: 'weightFrom' | 'sizeFrom') => {
    const pkg = count(key, 'package');
    const item = count(key, 'item');
    if (!pkg && !item) return '';
    const of = rows.length > 1 ? ` (${pkg + item} dari ${rows.length} varian)` : '';
    return `${what}${of} diambil dari info produk toko` + (item ? (pkg ? '; sebagian memakai ukuran barang tanpa kemasan' : ', ukuran barang tanpa kemasan') : '') + '.';
  };
  const notes = [part('Berat', 'weightFrom'), part('Ukuran', 'sizeFrom')].filter(Boolean);
  if (notes.length) notes.push('Angka toko kadang hanya berat barang; tambah bila kemasan terasa lebih berat.');
  return { src, note: notes.join(' ') };
}

function emptyProduct(actor: AuthUser, id: string, patch: Partial<ProductDoc>): ProductDoc {
  const now = FieldValue.serverTimestamp();
  const name = patch.name ?? '';
  return {
    name,
    originalName: '',
    slug: productSlug(name, id),
    description: '',
    shopCategory: 'other',
    category: '',
    storeName: '',
    sourceUrl: null,
    sourceType: 'offline',
    domesticShippingJpy: 0,
    imagePaths: [],
    optionNames: [],
    variants: [{ id: 'std', label: 'Standar', priceJpy: 0, weightKg: 0, lengthCm: null, widthCm: null, heightCm: null, stock: null, options: [], imagePaths: [] }],
    adminNotes: '',
    featured: false,
    allowHemat: false,
    status: 'draft',
    fieldSources: {},
    ai: null,
    importId: null,
    importNotes: [],
    lastCheckedAt: now,
    publishedAt: null,
    createdAt: now,
    updatedAt: now,
    createdBy: actor.uid,
    updatedBy: actor.uid,
    ...patch,
  };
}

const MAX_IMPORT_PHOTOS = 60;
const PHOTOS_PER_VARIANT = Math.min(5, MAX_VARIANT_PHOTOS);

/** Runs fn over items with at most `limit` running at once; results keep the input order. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** Store variants worth importing: at least two, each with one value per option, combinations unique. */
function usableVariants(v: FetchedVariants | null | undefined): (FetchedVariants & { dropped: boolean }) | null {
  if (!v || v.items.length < 2 || v.optionNames.length === 0 || v.optionNames.length > 3) return null;
  const seen = new Set<string>();
  const items = v.items
    .map((it) => ({ ...it, options: it.options.map((o) => o.replace(/\s+/g, ' ').trim()) }))
    .filter((it) => {
      if (it.options.length !== v.optionNames.length || it.options.some((o) => !o)) return false;
      const k = it.options.join('\u0000').toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  if (items.length < 2) return null;
  return { optionNames: v.optionNames.map((n) => n.replace(/\s+/g, ' ').trim() || 'Pilihan'), items: items.slice(0, MAX_VARIANTS), dropped: items.length > MAX_VARIANTS || (v.total ?? 0) > v.items.length };
}

function extFor(contentType: string) {
  return contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : contentType === 'image/gif' ? 'gif' : 'jpg';
}

async function saveImage(productId: string, img: FetchedImage): Promise<string> {
  const path = `products/${productId}/${randomUUID().replace(/-/g, '').slice(0, 16)}.${extFor(img.contentType)}`;
  await storageBucket().file(path).save(img.data, { contentType: img.contentType, resumable: false, metadata: { cacheControl: 'public, max-age=86400' } });
  return path;
}

async function loadImages(paths: string[], max = 3): Promise<FetchedImage[]> {
  const out: FetchedImage[] = [];
  for (const p of paths.slice(0, max)) {
    try {
      const file = storageBucket().file(p);
      const [meta] = await file.getMetadata();
      const contentType = String(meta.contentType ?? '');
      if (!AI_IMAGE_TYPES.includes(contentType) || Number(meta.size ?? 0) > 5 * 1024 * 1024) continue;
      const [data] = await file.download();
      out.push({ data, contentType });
    } catch {
      /* missing photo: skip */
    }
  }
  return out;
}

async function runAi(input: Parameters<ReturnType<typeof getProductAi>>[0]) {
  try {
    return await getProductAi()(input);
  } catch (e) {
    if (e instanceof HttpError) throw e;
    console.error('[ai] product failed', e);
    throw new HttpError(502, 'ai_failed', 'AI sedang tidak bisa dihubungi. Coba lagi atau isi manual.');
  }
}

/** Facts from a page captured in the admin's browser: structured data first, then what the bookmark read from the page. */
function capturedProduct(c: ProductCapture): FetchedProduct {
  const parsed = parseProductHtml(c.html, c.url);
  const clean = (t: string) => t.replace(/\s+/g, ' ').trim();
  return {
    ...parsed,
    // structured data first; else the visible product heading the bookmark read, cleaner than <title> ("Amazon.co.jp: …")
    name: (findJsonLdProduct(c.html)?.name ? parsed.name : '') || clean(c.name).slice(0, 300) || parsed.name,
    priceJpy: parsed.priceJpy ?? (c.priceJpy && c.priceJpy > 0 ? c.priceJpy : null),
    imageUrls: [...new Set([...parsed.imageUrls, ...c.imageUrls])].slice(0, 8),
    variants: c.variants && c.variants.items.length >= 2 ? c.variants : parsed.variants,
    available: parsed.available ?? c.available,
    // structured data there names the brand (ワコム), not the shop
    storeName: /(^|\.)yodobashi\.com$/.test(new URL(c.url).hostname) ? guessMarketplace(c.url) : parsed.storeName,
    via: 'browser',
  };
}

/** Staff pastes a marketplace link: fetch facts + photos, let AI fill the rest, save a draft. */
export async function importProduct(actor: AuthUser, url: string, ip?: string, captured?: ProductCapture) {
  const ref = products().doc();
  const notes: string[] = [];
  let fetched: FetchedProduct | null = null;
  if (captured) {
    fetched = capturedProduct(captured);
  } else {
    try {
      fetched = await productFetcher().page(url);
    } catch (e) {
      notes.push(`Data dari halaman toko tidak bisa diambil (${e instanceof FetchError ? e.message : 'koneksi gagal'}). Lengkapi manual atau dengan AI.`);
    }
  }
  if (!captured && fetched && !fetched.name && !fetched.priceJpy && fetched.imageUrls.length === 0) {
    const info = fetched.pageInfo;
    notes.push(
      `Halaman toko terbuka${info ? ` (${Math.round(info.bytes / 1024)} KB${info.title ? `, judul "${info.title}"` : ', tanpa judul'})` : ''} tetapi tidak berisi data produk. ` +
        'Kemungkinan toko memblokir server atau data dimuat lewat JavaScript. Lengkapi manual' +
        ', atau pakai tombol "Kirim ke Sora" dari browser Anda' +
        (rakutenItemCode(url) ? ', atau isi RAKUTEN_APP_ID dan RAKUTEN_ACCESS_KEY agar memakai API resmi Rakuten.' : '.'),
    );
  }

  // Photos: the page's gallery, plus each variant's own photos. The same photo is stored once.
  const images: FetchedImage[] = [];
  const pathByUrl = new Map<string, Promise<string | null>>();
  let downloads = 0;
  const grab = (src: string) => {
    let p = pathByUrl.get(src);
    if (!p) {
      p = (async () => {
        if (downloads >= MAX_IMPORT_PHOTOS) return null;
        downloads++;
        try {
          const img = await productFetcher().image(src);
          const path = await saveImage(ref.id, img);
          if (images.length < 3 && AI_IMAGE_TYPES.includes(img.contentType) && img.data.length <= 5 * 1024 * 1024) images.push(img);
          return path;
        } catch {
          return null; // one broken image is not fatal
        }
      })();
      pathByUrl.set(src, p);
    }
    return p;
  };
  const grabAll = async (urls: string[], max: number) => {
    const out: string[] = [];
    for (const u of urls) {
      if (out.length >= max) break;
      const path = await grab(u);
      if (path && !out.includes(path)) out.push(path);
    }
    return out;
  };
  const imagePaths = await grabAll(fetched?.imageUrls ?? [], 6);

  const found = usableVariants(fetched?.variants);
  const variantPhotos = await mapLimit(found?.items ?? [], 4, (v) => grabAll(v.imageUrls, PHOTOS_PER_VARIANT));
  const anyPhotos = imagePaths.length > 0 || variantPhotos.some((x) => x.length > 0);
  if (fetched && (fetched.imageUrls.length > 0 || (found?.items.some((v) => v.imageUrls.length) ?? false)) && !anyPhotos) {
    notes.push('Foto dari toko tidak bisa diunduh. Upload foto manual.');
  }
  if (fetched?.available === false && !found) notes.push('Toko menandai produk ini sedang habis.');

  let ai: Awaited<ReturnType<typeof runAi>> | null = null;
  try {
    ai = await runAi({
      url,
      storeName: fetched?.storeName || guessMarketplace(url),
      originalName: fetched?.name ?? '',
      // product details first, so the AI sees them even when the long page text is cut
      originalDescription: [
        captured?.specText ? `Info produk:\n${captured.specText}` : '',
        fetched?.description ?? '',
        captured?.pageText ? `Teks halaman:\n${captured.pageText}` : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
      knownPriceJpy: fetched?.priceJpy ?? null,
      options: found ? { names: found.optionNames, variants: found.items.map((v) => ({ key: v.key, values: v.options })) } : null,
      images: images.slice(0, 3),
    });
  } catch (e) {
    notes.push(e instanceof HttpError ? e.message : 'AI gagal dipakai.');
  }

  const src: ProductDoc['fieldSources'] = {};
  const r = ai?.result;
  const name = r?.nameId?.trim() || fetched?.name || '';
  if (name) src.name = r?.nameId?.trim() ? 'ai' : 'marketplace';
  const description = r?.descriptionId?.trim() || fetched?.description || '';
  if (description) src.description = r?.descriptionId?.trim() ? 'ai' : 'marketplace';
  if (r) src.shopCategory = 'ai';
  const priceJpy = fetched?.priceJpy ?? (r?.priceJpy && r.priceJpy > 0 ? Math.round(r.priceJpy) : 0);
  if (priceJpy || found?.items.some((v) => v.priceJpy)) src.priceJpy = fetched?.priceJpy || found?.items.some((v) => v.priceJpy) ? 'marketplace' : 'ai';
  const pageSpecs = parseProductSpecs(captured?.specText, captured?.pageText, fetched?.description);
  const main = shippingFor(pageSpecs, r ? clampKg(r.unitWeightKg) : 0, aiSize(r?.packageSizeCm));
  const { weightKg, size } = main;
  let shipRows = [main];
  if (anyPhotos) src.imagePaths = 'marketplace';
  if (fetched?.shippingIncluded === false) notes.push('Toko menulis ongkir belum termasuk (送料別): isi ongkir domestik Jepang.');

  let optionNames: string[] = [];
  let variants: ProductVariant[] = [{ id: 'std', label: 'Standar', priceJpy, weightKg, ...size, stock: null, options: [], imagePaths: [] }];
  if (found) {
    // Amazon: each variant's own details page (F-91W and F-200 differ). Elsewhere the page's details serve all variants.
    const ownSpecs = found.items.some((v) => v.specText);
    shipRows = [];
    const aiNames = r?.optionNamesId?.map((n) => n.trim()).filter(Boolean) ?? [];
    optionNames = (aiNames.length === found.optionNames.length ? aiNames : found.optionNames).map((n) => n.slice(0, 30));
    const usedIds = new Set<string>();
    variants = found.items.map((v, i) => {
      const est = r?.variants?.find((x) => x.key === v.key);
      const aiValues = est?.optionsId?.map((o) => o.trim()) ?? [];
      const options = (aiValues.length === v.options.length && aiValues.every(Boolean) ? aiValues : v.options).map((o) => o.slice(0, 60));
      const id = /^[A-Za-z0-9_-]{1,32}$/.test(v.key) && !usedIds.has(v.key) ? v.key : `v${i + 1}`;
      usedIds.add(id);
      const vSize = est ? aiSize(est.packageSizeCm) : aiSize(r?.packageSizeCm);
      const aiKg = est && est.unitWeightKg > 0 ? clampKg(est.unitWeightKg) : r ? clampKg(r.unitWeightKg) : 0;
      const ship = shippingFor(ownSpecs ? parseProductSpecs(v.specText) : pageSpecs, aiKg, vSize.lengthCm ? vSize : aiSize(r?.packageSizeCm));
      shipRows.push(ship);
      return {
        id,
        label: options.join(' / ').slice(0, 80),
        priceJpy: v.priceJpy ?? priceJpy,
        weightKg: ship.weightKg,
        ...ship.size,
        stock: v.available === false ? 0 : null,
        options,
        imagePaths: variantPhotos[i] ?? [],
      };
    });
    // options shown in their original spelling too, so staff can match them on the store page
    const translated = variants.some((v, i) => v.options.join('|') !== found.items[i]!.options.join('|'));
    notes.push(
      `Ditemukan ${variants.length} varian (${optionNames.join(' × ')}). Foto, harga dan stok diambil per varian; berat dan ukuran dari info produk tiap varian, yang tidak ada ditebak AI.` +
        (translated ? ' Nama pilihan diterjemahkan AI, cek ejaannya.' : ''),
    );
    const noPrice = found.items.filter((v) => v.priceJpy == null).length;
    if (noPrice) notes.push(`${noPrice} varian tanpa harga di halaman toko: memakai harga utama, mohon cek.`);
    const soldOut = found.items.filter((v) => v.available === false).length;
    if (soldOut) notes.push(`${soldOut} varian sedang habis di toko: stoknya diisi 0 (tampil "habis").`);
    if (found.dropped) notes.push(`Hanya ${MAX_VARIANTS} varian pertama yang diambil (toko punya lebih banyak).`);
    if (downloads >= MAX_IMPORT_PHOTOS) notes.push(`Foto dibatasi ${MAX_IMPORT_PHOTOS} per produk; sebagian varian mungkin perlu foto tambahan.`);
  }

  const shipping = shippingSummary(shipRows);
  Object.assign(src, shipping.src);
  if (shipping.note) notes.push(shipping.note);

  const importRef = db().collection('productImports').doc();
  const doc = emptyProduct(actor, ref.id, {
    name: name.slice(0, 200),
    originalName: (fetched?.name ?? '').slice(0, 300),
    slug: productSlug(name, ref.id),
    description: description.slice(0, 5000),
    shopCategory: r?.shopCategory ?? 'other',
    storeName: (fetched?.storeName || guessMarketplace(url)).slice(0, 100),
    sourceUrl: url,
    sourceType: 'online',
    imagePaths,
    optionNames,
    variants,
    fieldSources: src,
    ai: r ? { prohibitedRisk: r.prohibitedRisk, prohibitedNote: r.prohibitedNote, confidence: r.confidence, notes: r.notes, model: ai!.model } : null,
    importId: importRef.id,
    importNotes: notes,
  });

  const batch = db().batch();
  batch.set(ref, doc);
  batch.set(importRef, {
    productId: ref.id,
    url,
    fetched: fetched ?? null,
    pageText: captured?.pageText ?? null,
    specText: captured?.specText || null,
    pageSpecs,
    ai: r ?? null,
    aiModel: ai?.model ?? null,
    aiUsage: ai?.usage ?? null,
    notes,
    createdBy: actor.uid,
    createdAt: FieldValue.serverTimestamp(),
  });
  writeAudit(batch, actor, { action: 'product.import', targetType: 'product', targetId: ref.id, after: { url, name: doc.name } }, ip);
  await batch.commit();
  return getProductAdmin(ref.id);
}

/** Offline-store product (Daiso, Mode Off shop floor): empty draft; staff upload photos, then ask AI. */
export async function createManualProduct(actor: AuthUser, input: { name: string; storeName: string }, ip?: string) {
  const ref = products().doc();
  const doc = emptyProduct(actor, ref.id, { name: input.name, storeName: input.storeName, fieldSources: input.name ? { name: 'manual' } : {} });
  const batch = db().batch();
  batch.set(ref, doc);
  writeAudit(batch, actor, { action: 'product.create', targetType: 'product', targetId: ref.id, after: { name: input.name } }, ip);
  await batch.commit();
  return getProductAdmin(ref.id);
}

/** Runs AI on the saved photos and text; fills only fields not typed by staff. */
export async function aiFillProduct(actor: AuthUser, id: string, ip?: string) {
  const ref = products().doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw notFound('Produk tidak ditemukan');
  const p = normalized(snap.data() as ProductDoc);
  const images = await loadImages(allPhotoPaths(p));
  if (images.length === 0 && !p.name && !p.originalName && !p.sourceUrl) {
    throw badRequest('Upload foto produk atau isi nama dulu, supaya AI punya bahan.');
  }
  const ai = await runAi({
    url: p.sourceUrl,
    storeName: p.storeName,
    originalName: p.originalName || p.name,
    originalDescription: p.description,
    knownPriceJpy: p.variants[0]?.priceJpy || null,
    options: p.optionNames.length && p.variants.length > 1 ? { names: p.optionNames, variants: p.variants.map((v) => ({ key: v.id, values: v.options })) } : null,
    images,
  });
  const r = ai.result;
  const src = { ...p.fieldSources };
  const patch: Partial<ProductDoc> = {};
  const free = (f: keyof ProductDoc['fieldSources']) => src[f] !== 'manual' && src[f] !== 'marketplace';
  if (free('name') && r.nameId.trim()) {
    patch.name = r.nameId.trim().slice(0, 200);
    src.name = 'ai';
  }
  if (free('description') && r.descriptionId.trim()) {
    patch.description = r.descriptionId.trim().slice(0, 5000);
    src.description = 'ai';
  }
  if (src.shopCategory !== 'manual') {
    patch.shopCategory = r.shopCategory;
    src.shopCategory = 'ai';
  }
  const variants = p.variants.map((v) => ({ ...v }));
  // per-variant estimate when AI gave one (sizes S vs XL weigh differently), else the product's
  const estFor = (id: string) => r.variants?.find((x) => x.key === id);
  // weight read from the store page is kept, like a staff correction; AI only fills variants still without one
  if (src.weightKg !== 'manual') {
    let filled = false;
    for (const v of variants) {
      const est = estFor(v.id);
      if (!v.weightKg || src.weightKg === 'ai') {
        v.weightKg = clampKg(est && est.unitWeightKg > 0 ? est.unitWeightKg : r.unitWeightKg);
        filled = true;
      }
    }
    if (filled) src.weightKg = 'ai';
  }
  const size = aiSize(r.packageSizeCm);
  if (src.sizeCm !== 'manual' && src.sizeCm !== 'marketplace' && size.lengthCm) {
    for (const v of variants) {
      const est = estFor(v.id);
      const vSize = est ? aiSize(est.packageSizeCm) : size;
      if (!variantDimensions(v) || src.sizeCm === 'ai') Object.assign(v, vSize.lengthCm ? vSize : size);
    }
    src.sizeCm = 'ai';
  }
  if (free('priceJpy') && r.priceJpy && r.priceJpy > 0) {
    for (const v of variants) if (!v.priceJpy) v.priceJpy = Math.round(r.priceJpy);
    src.priceJpy = 'ai';
  }
  patch.variants = variants;
  patch.fieldSources = src;
  patch.ai = { prohibitedRisk: r.prohibitedRisk, prohibitedNote: r.prohibitedNote, confidence: r.confidence, notes: r.notes, model: ai.model };
  const batch = db().batch();
  batch.update(ref, { ...patch, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
  batch.set(db().collection('productImports').doc(), {
    productId: id,
    url: p.sourceUrl,
    fetched: null,
    ai: r,
    aiModel: ai.model,
    aiUsage: ai.usage ?? null,
    notes: ['AI dari foto/teks tersimpan'],
    createdBy: actor.uid,
    createdAt: FieldValue.serverTimestamp(),
  });
  writeAudit(batch, actor, { action: 'product.ai', targetType: 'product', targetId: id, after: { fields: Object.keys(patch) } }, ip);
  await batch.commit();
  return getProductAdmin(id);
}

function valuesEqual(a: unknown, b: unknown) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

export async function updateProduct(actor: AuthUser, id: string, input: ProductUpdate, ip?: string) {
  const ref = products().doc(id);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound('Produk tidak ditemukan');
    const before = normalized(snap.data() as ProductDoc);
    // New photos must sit in this product's folder; photos the product already has (e.g. imported from the store) stay allowed.
    const known = new Set(allPhotoPaths(before));
    const sent = [...(input.imagePaths ?? []), ...(input.variants ?? []).flatMap((v) => v.imagePaths ?? [])];
    const bad = [...new Set(sent)].filter((p) => !p.startsWith(`products/${id}/`) && !known.has(p));
    if (bad.length) {
      console.warn('[products] rejected photo paths', { id, bad, stored: [...known] });
      throw badRequest(`Foto produk tidak valid: ${bad.join(', ')}`);
    }
    const patch: Record<string, unknown> = { ...input };
    const src = { ...before.fieldSources };
    if (input.name !== undefined && input.name !== before.name) src.name = 'manual';
    if (input.description !== undefined && input.description !== before.description) src.description = 'manual';
    if (input.shopCategory !== undefined && input.shopCategory !== before.shopCategory) src.shopCategory = 'manual';
    if (input.imagePaths !== undefined && !valuesEqual(input.imagePaths, before.imagePaths)) src.imagePaths = 'manual';
    if (input.variants !== undefined) {
      const old = (vid: string) => before.variants.find((v) => v.id === vid);
      if (input.variants.some((v) => v.priceJpy !== old(v.id)?.priceJpy)) src.priceJpy = 'manual';
      if (input.variants.some((v) => v.weightKg !== old(v.id)?.weightKg)) src.weightKg = 'manual';
      const sizeKey = (v?: { lengthCm?: number | null; widthCm?: number | null; heightCm?: number | null }) => `${v?.lengthCm ?? ''}x${v?.widthCm ?? ''}x${v?.heightCm ?? ''}`;
      if (input.variants.some((v) => sizeKey(v) !== sizeKey(old(v.id)))) src.sizeCm = 'manual';
      if (input.variants.some((v) => !valuesEqual(v.imagePaths, old(v.id)?.imagePaths ?? []))) src.imagePaths = 'manual';
      // with options, the label is always the option values ("Hitam / M")
      const names = input.optionNames ?? before.optionNames;
      patch.variants = input.variants.map((v) => (names.length ? { ...v, label: variantDisplayLabel(v).slice(0, 80) } : { ...v, options: [] }));
    }
    patch.fieldSources = src;
    if (input.name && !before.publishedAt) patch.slug = productSlug(input.name, id);
    if (input.sourceUrl !== undefined && input.sourceUrl !== null && !/^https?:\/\//.test(input.sourceUrl)) throw badRequest('Link sumber tidak valid');

    const next = { ...before, ...patch } as ReturnType<typeof normalized>;
    if (input.optionNames !== undefined || input.variants !== undefined) {
      const optionProblems = variantOptionProblems(next.optionNames, next.variants);
      if (optionProblems.length) throw badRequest(`Varian belum lengkap: ${optionProblems.join('; ')}`);
    }
    if (before.status === 'published') {
      const problems = publishProblems(next);
      if (problems.length) throw conflict(`Produk sedang tayang, perubahan ini membuatnya tidak lengkap: ${problems.join('; ')}`);
    }
    tx.update(ref, { ...patch, lastCheckedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
    const changed = Object.keys(input);
    writeAudit(
      tx,
      actor,
      {
        action: 'product.update',
        targetType: 'product',
        targetId: id,
        before: Object.fromEntries(changed.map((k) => [k, (before as unknown as Record<string, unknown>)[k] ?? null])),
        after: input,
      },
      ip,
    );
    return { id };
  });
}

export function publishProblems(p: Pick<ProductDoc, 'name' | 'imagePaths' | 'variants'>): string[] {
  const out: string[] = [];
  if (!p.name || p.name.length < 2) out.push('nama produk belum diisi');
  if (allPhotoPaths(p).length === 0) out.push('belum ada foto');
  if (p.variants.length === 0) out.push('belum ada varian');
  for (const v of p.variants) {
    if (!(v.priceJpy > 0)) out.push(`harga JPY varian "${v.label}" belum diisi`);
    if (!(v.weightKg > 0)) out.push(`berat varian "${v.label}" belum diisi`);
  }
  return out;
}

export async function setProductStatus(actor: AuthUser, id: string, status: ProductListingStatus, ip?: string) {
  const ref = products().doc(id);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound('Produk tidak ditemukan');
    const p = snap.data() as ProductDoc;
    if (status === 'published') {
      const problems = publishProblems(p);
      if (problems.length) throw conflict(`Belum bisa ditayangkan: ${problems.join('; ')}`);
    }
    const now = FieldValue.serverTimestamp();
    tx.update(ref, { status, updatedAt: now, updatedBy: actor.uid, ...(status === 'published' && !p.publishedAt ? { publishedAt: now } : {}) });
    writeAudit(tx, actor, { action: 'product.status', targetType: 'product', targetId: id, before: { status: p.status }, after: { status } }, ip);
    return { id, status };
  });
}

function adminView(snap: DocumentSnapshot, pricing: PricingSettings, cargo: CargoSettings) {
  const p = normalized(snap.data() as ProductDoc);
  return {
    id: snap.id,
    ...toJson<Record<string, unknown>>(p),
    variants: p.variants.map((v) => ({
      ...v,
      billableKg: storeBillableKg(v, cargo),
      priceIdr: v.priceJpy > 0 && v.weightKg > 0 ? storeUnitPrice({ ...v, domesticShippingJpy: p.domesticShippingJpy, category: p.category }, pricing, cargo) : null,
    })),
    problems: publishProblems(p),
  };
}

export async function getProductAdmin(id: string) {
  const [snap, pricing, cargo] = await Promise.all([products().doc(id).get(), getPricing(), getCargo()]);
  if (!snap.exists) throw notFound('Produk tidak ditemukan');
  return adminView(snap, pricing.value, cargo.value);
}

export async function listProductsAdmin() {
  const [snap, pricing, cargo] = await Promise.all([products().orderBy('updatedAt', 'desc').limit(1000).get(), getPricing(), getCargo()]);
  return snap.docs.map((d) => adminView(d, pricing.value, cargo.value));
}

/** Price preview for the edit form, before saving. */
type PreviewVariant = { priceJpy: number; weightKg: number; lengthCm?: number | null; widthCm?: number | null; heightCm?: number | null };

/** Price preview for the edit form, before saving: price and billable weight per variant. */
export async function previewProductPrices(input: { domesticShippingJpy: number; category: string; variants: PreviewVariant[] }) {
  const [pricing, cargo] = await Promise.all([getPricing(), getCargo()]);
  return input.variants.map((v) => ({
    priceIdr:
      v.priceJpy > 0 && v.weightKg > 0
        ? storeUnitPrice({ ...v, domesticShippingJpy: input.domesticShippingJpy, category: input.category }, pricing.value, cargo.value)
        : null,
    billableKg: storeBillableKg(v, cargo.value),
  }));
}

// ---------- public catalog ----------

const LISTED: ProductListingStatus[] = ['published', 'sold_out'];

function variantAvailable(v: ProductVariant) {
  return v.stock === null || v.stock === undefined || v.stock > 0;
}

/** Hemat is offered for a product when it is switched on in cargo settings and the product can be repacked. */
function offersHemat(p: Pick<ProductDoc, 'allowHemat'>, cargo: CargoSettings) {
  return hematRules(cargo).hematEnabled && !!p.allowHemat;
}

function card(id: string, p: ProductDoc, pricing: PricingSettings, cargo: CargoSettings): StoreProductCard {
  const prices = p.variants.map((v) => storeUnitPrice({ ...v, domesticShippingJpy: p.domesticShippingJpy, category: p.category }, pricing, cargo));
  const hematPrices = offersHemat(p, cargo)
    ? p.variants.map((v) => storeUnitPrice({ ...v, domesticShippingJpy: p.domesticShippingJpy, category: p.category }, pricing, cargo, 'hemat'))
    : null;
  return {
    id,
    slug: p.slug,
    name: p.name,
    shopCategory: p.shopCategory,
    imagePath: p.imagePaths[0] ?? p.variants.find((v) => v.imagePaths?.length)?.imagePaths?.[0] ?? null,
    fromPriceIdr: Math.min(...prices),
    fromHematPriceIdr: hematPrices ? Math.min(...hematPrices) : null,
    variantCount: p.variants.length,
    soldOut: p.status === 'sold_out' || !p.variants.some(variantAvailable),
    featured: !!p.featured,
  };
}

export async function listCatalog() {
  const [snap, pricing, cargo] = await Promise.all([products().where('status', 'in', LISTED).get(), getPricing(), getCargo()]);
  const items = snap.docs
    .map((d) => ({ c: card(d.id, d.data() as ProductDoc, pricing.value, cargo.value), at: (d.data().publishedAt as Timestamp | null)?.toMillis() ?? 0 }))
    .sort((a, b) => Number(a.c.soldOut) - Number(b.c.soldOut) || b.at - a.at)
    .map((x) => x.c);
  return { products: items, categories: SHOP_CATEGORIES.filter((c) => items.some((i) => i.shopCategory === c)) };
}

export async function getCatalogProduct(slugOrId: string): Promise<StoreProductDetail> {
  const bySlug = await products().where('slug', '==', slugOrId).limit(1).get();
  let snap: DocumentSnapshot | undefined = bySlug.docs[0];
  if (!snap && /^[A-Za-z0-9]{6,64}$/.test(slugOrId)) {
    const byId = await products().doc(slugOrId).get();
    if (byId.exists) snap = byId;
  }
  const raw = snap?.data() as ProductDoc | undefined;
  if (!snap || !raw || !LISTED.includes(raw.status)) throw notFound('Produk tidak ditemukan');
  const p = normalized(raw);
  const [pricing, cargo] = await Promise.all([getPricing(), getCargo()]);
  const c = card(snap.id, p, pricing.value, cargo.value);
  const hemat = offersHemat(p, cargo.value);
  const h = hematRules(cargo.value);
  return {
    id: c.id,
    slug: c.slug,
    name: c.name,
    shopCategory: c.shopCategory,
    soldOut: c.soldOut,
    featured: c.featured,
    description: p.description,
    imagePaths: p.imagePaths,
    optionNames: p.optionNames,
    variants: p.variants.map((v) => ({
      id: v.id,
      label: variantDisplayLabel(v),
      options: v.options,
      imagePaths: v.imagePaths,
      priceIdr: storeUnitPrice({ ...v, domesticShippingJpy: p.domesticShippingJpy, category: p.category }, pricing.value, cargo.value),
      hematPriceIdr: hemat
        ? storeUnitPrice({ ...v, domesticShippingJpy: p.domesticShippingJpy, category: p.category }, pricing.value, cargo.value, 'hemat')
        : null,
      weightKg: v.weightKg,
      billableKg: storeBillableKg(v, cargo.value),
      available: p.status === 'published' && variantAvailable(v),
      stockLeft: v.stock != null && v.stock <= 5 ? v.stock : null,
    })),
    cargoTariffPerKg: cargo.value.customerTariffPerKg,
    minChargeableKg: cargo.value.minChargeableKg,
    weightRule: describeWeightRule(cargo.value),
    hemat: hemat ? { etaText: h.hematEtaText, weightRule: describeWeightRule(cargo.value, 'hemat') } : null,
    langsungEtaText: h.langsungEtaText,
  };
}

interface ResolvedLine {
  line: CartLine;
  product: ProductDoc | null;
  variant: ProductVariant | null;
  problem: string | null;
}

function resolveLines(lines: CartLine[], snaps: Map<string, DocumentSnapshot>): ResolvedLine[] {
  const merged = new Map<string, CartLine>();
  for (const l of lines) {
    const k = `${l.productId}:${l.variantId}`;
    const prev = merged.get(k);
    merged.set(k, prev ? { ...l, quantity: prev.quantity + l.quantity } : l);
  }
  return [...merged.values()].map((line) => {
    const snap = snaps.get(line.productId);
    const product = snap?.exists ? (snap.data() as ProductDoc) : null;
    const variant = product?.variants.find((v) => v.id === line.variantId) ?? null;
    let problem: string | null = null;
    if (!product || !LISTED.includes(product.status)) problem = 'Produk sudah tidak dijual';
    else if (!variant) problem = 'Varian sudah tidak tersedia';
    else if (product.status !== 'published' || !variantAvailable(variant)) problem = 'Stok habis';
    else if (variant.stock != null && variant.stock < line.quantity) problem = `Stok tinggal ${variant.stock}`;
    else if (!(variant.priceJpy > 0) || !(variant.weightKg > 0)) problem = 'Produk sedang diperbarui';
    return { line, product, variant, problem };
  });
}

function quoteFromResolved(
  resolved: ResolvedLine[],
  pricing: PricingSettings,
  cargo: CargoSettings,
  policy: 'full_upfront' | 'two_stage',
  mode: ShippingMode = 'langsung',
) {
  const ok = resolved.filter((r) => !r.problem);
  if (ok.length === 0) return null;
  return storeQuote(
    ok.map((r) => ({
      productId: r.line.productId,
      variantId: r.line.variantId,
      name: r.product!.variants.length > 1 ? `${r.product!.name} (${variantDisplayLabel(r.variant!)})` : r.product!.name,
      quantity: r.line.quantity,
      priceJpy: r.variant!.priceJpy,
      weightKg: r.variant!.weightKg,
      lengthCm: r.variant!.lengthCm ?? null,
      widthCm: r.variant!.widthCm ?? null,
      heightCm: r.variant!.heightCm ?? null,
      domesticShippingJpy: r.product!.domesticShippingJpy,
      category: r.product!.category,
    })),
    pricing,
    cargo,
    policy,
    mode,
  );
}

/** Cart products that block Hemat (only meaningful when Hemat is switched on). */
function hematBlockers(resolved: ResolvedLine[]) {
  return resolved.filter((r) => !r.problem && !r.product!.allowHemat).map((r) => r.product!.name);
}

async function getSnaps(ids: string[], tx?: FirebaseFirestore.Transaction) {
  const refs = [...new Set(ids)].map((id) => products().doc(id));
  const snaps = refs.length ? (tx ? await tx.getAll(...refs) : await db().getAll(...refs)) : [];
  return new Map(snaps.map((s) => [s.id, s]));
}

/** Cart summary, no login needed. Lines with a problem are reported and left out of the total. */
export async function quoteCart(lines: CartLine[], requested: ShippingMode = 'langsung'): Promise<StoreQuoteView> {
  const [snaps, pricing, cargo, general] = await Promise.all([getSnaps(lines.map((l) => l.productId)), getPricing(), getCargo(), getGeneral()]);
  const resolved = resolveLines(lines, snaps);
  const h = hematRules(cargo.value);
  const blockers = h.hematEnabled ? hematBlockers(resolved) : [];
  const hematOk = h.hematEnabled && blockers.length === 0;
  const policy = general.value.paymentPolicy;
  const langsung = quoteFromResolved(resolved, pricing.value, cargo.value, policy, 'langsung');
  const hemat = hematOk ? quoteFromResolved(resolved, pricing.value, cargo.value, policy, 'hemat') : null;
  const mode: ShippingMode = requested === 'hemat' && hemat ? 'hemat' : 'langsung';
  const q = mode === 'hemat' ? hemat : langsung;
  const okLines = resolved.filter((r) => !r.problem);
  return {
    shippingMode: mode,
    options: langsung
      ? {
          langsung: { totalIdr: langsung.quote.totals.totalIdr, etaText: h.langsungEtaText },
          hemat: hemat ? { totalIdr: hemat.quote.totals.totalIdr, etaText: h.hematEtaText } : null,
        }
      : undefined,
    hematBlockedBy: blockers,
    repackFeeIdr: q?.repackFeeIdr ?? 0,
    lines: okLines.map((r, i) => {
      const unit = storeUnitPrice({ ...r.variant!, domesticShippingJpy: r.product!.domesticShippingJpy, category: r.product!.category }, pricing.value, cargo.value, mode);
      return { productId: r.line.productId, variantId: r.line.variantId, name: q!.quote.lines[i]!.name, quantity: r.line.quantity, unitPriceIdr: unit, lineTotalIdr: unit * r.line.quantity };
    }),
    listedTotalIdr: q?.listedTotalIdr ?? 0,
    totalWeightKg: q?.totalWeightKg ?? 0,
    chargeableKg: q?.quote.cargo?.chargeableKg ?? 0,
    cargoAdjustmentIdr: q?.cargoAdjustmentIdr ?? 0,
    weightRule: describeWeightRule(cargo.value, mode),
    totalIdr: q?.quote.totals.totalIdr ?? 0,
    problems: resolved.filter((r) => r.problem).map((r) => ({ productId: r.line.productId, variantId: r.line.variantId, message: r.problem! })),
  };
}

/**
 * Customer buys from the shop: one order with an already-accepted quotation built from catalog prices,
 * straight to "Menunggu Pembayaran". From there everything follows the regular order flow.
 */
export async function checkoutStore(user: AuthUser, input: Checkout) {
  if (user.role !== 'customer') throw forbidden('Akun staf tidak bisa berbelanja. Pakai akun pelanggan.');
  const [pricing, cargo, general] = await Promise.all([getPricing(), getCargo(), getGeneral()]);
  const methods = general.value.paymentMethods.filter((m) => m.active);
  if (methods.length === 0) throw conflict('Pembayaran belum bisa diterima saat ini. Hubungi admin lewat WhatsApp.');

  const userRef = db().collection('users').doc(user.uid);
  const orderRef = db().collection('orders').doc();
  const quotationRef = db().collection('quotations').doc();

  return db().runTransaction(async (tx) => {
    const profileSnap = await tx.get(userRef);
    if (!profileSnap.exists) throw badRequest('Lengkapi profil (nama dan WhatsApp) sebelum checkout');
    const profile = profileSnap.data()!;
    if (profile.status === 'suspended') throw forbidden('Akun Anda sedang dinonaktifkan. Hubungi admin.');

    const snaps = await getSnaps(input.items.map((l) => l.productId), tx);
    const resolved = resolveLines(input.items, snaps);
    const bad = resolved.find((r) => r.problem);
    if (bad) throw conflict(`${bad.product?.name ?? 'Produk'}: ${bad.problem}. Perbarui keranjang dulu.`);
    const mode = input.shippingMode;
    if (mode === 'hemat') {
      if (!hematRules(cargo.value).hematEnabled) throw conflict('Pengiriman Hemat sedang tidak tersedia. Pilih Langsung.');
      const blockers = hematBlockers(resolved);
      if (blockers.length) throw conflict(`${blockers.join(', ')} tidak bisa dikirim Hemat. Pilih Langsung atau pisahkan pesanannya.`);
    }
    const sq = quoteFromResolved(resolved, pricing.value, cargo.value, general.value.paymentPolicy, mode)!;
    const q = sq.quote;
    if (input.expectedTotalIdr !== undefined && input.expectedTotalIdr !== q.totals.totalIdr) {
      throw conflict('Harga berubah sejak keranjang dibuka (kurs atau tarif diperbarui). Cek total baru lalu checkout lagi.');
    }

    const orderNo = await nextOrderNo(tx);
    const now = FieldValue.serverTimestamp();
    const expiresAt = Timestamp.fromMillis(Date.now() + pricing.value.quotationValidityHours * 3600_000);
    const storeLines = resolved.map((r) => ({ productId: r.line.productId, variantId: r.line.variantId, quantity: r.line.quantity }));

    tx.set(orderRef, {
      orderNo,
      source: 'store',
      shippingMode: mode,
      storeLines,
      stockReserved: resolved.some((r) => r.variant!.stock != null),
      customerId: user.uid,
      customerName: profile.name,
      customerEmail: profile.email,
      customerWhatsapp: profile.whatsapp,
      status: 'awaiting_payment' satisfies OrderStatus,
      itemCount: resolved.length,
      customerNotes: input.customerNotes,
      currentQuotationId: quotationRef.id,
      quotationCount: 1,
      totalIdr: q.totals.totalIdr,
      dueNowIdr: q.totals.dueNowIdr,
      paidIdr: 0,
      quotationExpiresAt: expiresAt,
      createdAt: now,
      updatedAt: now,
      statusUpdatedAt: now,
    });

    const itemIds: string[] = [];
    resolved.forEach((r, position) => {
      const itemRef = orderRef.collection('items').doc();
      itemIds.push(itemRef.id);
      tx.set(itemRef, {
        // the source link stays with staff (product page in the dashboard), not on the customer-readable item
        url: '',
        name: q.lines[position]!.name,
        quantity: r.line.quantity,
        size: '',
        color: '',
        variation: r.product!.variants.length > 1 ? variantDisplayLabel(r.variant!) : '',
        notes: r.product!.sourceType === 'offline' ? `Toko offline: ${r.product!.storeName}` : '',
        imagePaths: (r.variant!.imagePaths?.length ? r.variant!.imagePaths : r.product!.imagePaths).slice(0, 1),
        position,
        customerId: user.uid,
        priceJpy: r.variant!.priceJpy,
        category: r.product!.category,
        marketplace: r.product!.storeName || (r.product!.sourceUrl ? guessMarketplace(r.product!.sourceUrl) : ''),
        productStatus: 'waiting_for_purchase',
        productId: r.line.productId,
        variantId: r.line.variantId,
        createdAt: now,
        updatedAt: now,
      });
    });

    const h = hematRules(cargo.value);
    const view = customerView(q, mode === 'hemat' ? h.hematEtaText : h.langsungEtaText);
    tx.set(quotationRef, {
      orderId: orderRef.id,
      orderNo,
      customerId: user.uid,
      version: 1,
      status: 'accepted',
      ...view,
      lines: view.lines.map((l, i) => ({ ...l, itemId: itemIds[i] })),
      paymentMethods: methods.map(({ active: _a, ...m }) => m),
      customerMessage: 'Pesanan dari Toko Sora Jastip. Silakan bayar sesuai total di bawah.',
      expiresAt,
      createdAt: now,
      createdBy: user.uid,
      decidedAt: now,
      rejectReason: '',
      source: 'store',
      shippingMode: mode,
    });
    tx.set(db().collection('quotationInternals').doc(quotationRef.id), {
      orderId: orderRef.id,
      quotationId: quotationRef.id,
      rate: q.rate,
      lines: q.lines.map((l, i) => ({ ...l, itemId: itemIds[i] })),
      totals: q.totals,
      internal: q.internal,
      adjustment: null,
      cargo: q.cargo,
      cargoEstimateSource: 'store_catalog',
      aiEstimateId: null,
      pricingVersion: pricing.version,
      pricingSnapshot: pricing.value,
      cargoVersion: cargo.version,
      cargoSnapshot: cargo.value,
      generalVersion: general.version,
      storeListedTotalIdr: sq.listedTotalIdr,
      storeCargoAdjustmentIdr: sq.cargoAdjustmentIdr,
      shippingMode: mode,
      createdAt: now,
      createdBy: user.uid,
    });

    // reserve limited stock
    for (const [pid, snap] of snaps) {
      const p = snap.data() as ProductDoc;
      const mine = resolved.filter((r) => r.line.productId === pid);
      if (!mine.some((r) => r.variant!.stock != null)) continue;
      const variants = p.variants.map((v) => {
        const used = mine.filter((r) => r.variant!.id === v.id).reduce((s, r) => s + r.line.quantity, 0);
        return v.stock != null && used ? { ...v, stock: v.stock - used } : v;
      });
      const soldOut = !variants.some(variantAvailable);
      tx.update(snap.ref, { variants, ...(soldOut ? { status: 'sold_out' } : {}), updatedAt: now });
    }

    tx.set(orderRef.collection('events').doc(), {
      customerId: user.uid,
      type: 'created',
      from: null,
      to: 'awaiting_payment',
      note: 'Pesanan dari Toko dibuat. Silakan lakukan pembayaran.',
      visibleToCustomer: true,
      actorId: user.uid,
      actorRole: user.role,
      actorName: profile.name,
      createdAt: now,
    });
    tx.update(userRef, { orderCount: FieldValue.increment(1), lastOrderAt: now });
    return { id: orderRef.id, orderNo, totalIdr: q.totals.totalIdr };
  });
}

/**
 * Cancelling an unpaid shop order puts reserved stock back. Call inside the cancel transaction:
 * the returned function does the writes after all reads.
 */
export async function prepareStockRelease(tx: FirebaseFirestore.Transaction, order: FirebaseFirestore.DocumentData) {
  if (order.source !== 'store' || !order.stockReserved || order.stockReleased) return null;
  const lines = (order.storeLines ?? []) as CartLine[];
  const snaps = await getSnaps(lines.map((l) => l.productId), tx);
  return () => {
    for (const [pid, snap] of snaps) {
      if (!snap.exists) continue;
      const p = snap.data() as ProductDoc;
      const mine = lines.filter((l) => l.productId === pid);
      const variants = p.variants.map((v) => {
        const qty = mine.filter((l) => l.variantId === v.id).reduce((s, l) => s + l.quantity, 0);
        return v.stock != null && qty ? { ...v, stock: v.stock + qty } : v;
      });
      tx.update(snap.ref, {
        variants,
        ...(p.status === 'sold_out' && variants.some(variantAvailable) ? { status: 'published' } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    return true;
  };
}
