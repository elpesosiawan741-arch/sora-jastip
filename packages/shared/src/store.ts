/**
 * Storefront (Toko): catalog products bought in Japan on demand, sold at a total price computed
 * with the same pricing engine as quotations. Pure code only; the API owns all writes.
 */
import { z } from 'zod';
import { priceProductLine, quotationRate, roundUpTo, volumetricWeight, type CargoSettings, type Dimensions, type PricingSettings, type ShippingMode } from './pricing';
import { buildQuotation, type QuoteInput, type QuoteResult } from './quotation';
import { optionalText, text } from './schemas';
import type { PaymentPolicy } from './schemas';

export const PRODUCT_LISTING_STATUSES = ['draft', 'published', 'sold_out', 'archived'] as const;
export type ProductListingStatus = (typeof PRODUCT_LISTING_STATUSES)[number];
export const PRODUCT_LISTING_STATUS_LABELS: Record<ProductListingStatus, string> = {
  draft: 'Draft',
  published: 'Tayang',
  sold_out: 'Habis',
  archived: 'Arsip',
};

/** Categories shown to shoppers. Pricing categories (markup rules) are separate and optional. */
export const SHOP_CATEGORIES = [
  'snack',
  'beauty',
  'fashion',
  'home',
  'toys',
  'electronics',
  'stationery',
  'health',
  'other',
] as const;
export type ShopCategory = (typeof SHOP_CATEGORIES)[number];
export const SHOP_CATEGORY_LABELS: Record<ShopCategory, string> = {
  snack: 'Makanan & Snack',
  beauty: 'Kecantikan & Skincare',
  fashion: 'Fashion & Tas',
  home: 'Rumah Tangga',
  toys: 'Mainan, Anime & Hobi',
  electronics: 'Elektronik & Gadget',
  stationery: 'Buku & Alat Tulis',
  health: 'Kesehatan & Suplemen',
  other: 'Lainnya',
};

export const FIELD_SOURCES = ['marketplace', 'ai', 'manual'] as const;
export type FieldSource = (typeof FIELD_SOURCES)[number];
export const FIELD_SOURCE_LABELS: Record<FieldSource, string> = { marketplace: 'Marketplace', ai: 'AI', manual: 'Manual' };

/** Product fields whose origin is tracked so admins know what to double-check. */
export const TRACKED_PRODUCT_FIELDS = ['name', 'description', 'shopCategory', 'priceJpy', 'weightKg', 'sizeCm', 'imagePaths'] as const;
export type TrackedProductField = (typeof TRACKED_PRODUCT_FIELDS)[number];

/**
 * Hosts our server may fetch product data from (staff-only import). Anything else is refused, so the
 * import can never be pointed at internal addresses. Matching is on the registrable domain suffix.
 */
export const IMPORT_ALLOWED_DOMAINS = [
  'rakuten.co.jp',
  'amazon.co.jp',
  'mercari.com',
  'yahoo.co.jp',
  'zozo.jp',
  'uniqlo.com',
  'suruga-ya.jp',
  'fril.jp',
  'daisonet.com',
  'netmall.hardoff.co.jp',
  'mandarake.co.jp',
  'animate-onlineshop.jp',
  'muji.com',
  'loft.co.jp',
  'matsukiyococokara-online.com',
  'cosme.com',
  'donki.com',
  'pokemoncenter-online.com',
  'yodobashi.com',
] as const;

export function importHostAllowed(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return IMPORT_ALLOWED_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
}

export function checkImportUrl(raw: string): { ok: true; url: string } | { ok: false; reason: string } {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return { ok: false, reason: 'URL tidak valid' };
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { ok: false, reason: 'Hanya URL http/https' };
  if (u.username || u.password || u.port) return { ok: false, reason: 'URL tidak didukung' };
  if (!importHostAllowed(u.hostname)) {
    return { ok: false, reason: 'Toko ini belum ada di daftar impor otomatis. Isi data manual, atau minta toko ditambahkan.' };
  }
  u.protocol = 'https:';
  return { ok: true, url: u.toString() };
}

export const productImagePathPattern = /^products\/[A-Za-z0-9]{6,128}\/[A-Za-z0-9._-]{1,128}$/;
/** Option groups per product, like Amazon's "Warna" and "Ukuran". */
export const MAX_PRODUCT_OPTIONS = 3;
export const MAX_VARIANTS = 30;
export const MAX_VARIANT_PHOTOS = 8;

/** Display name of a variant: its option values ("Hitam / M"), else its own label. */
export function variantDisplayLabel(v: { label: string; options?: string[] | null }): string {
  return v.options && v.options.length ? v.options.join(' / ') : v.label;
}

/**
 * Problems with a product's option setup: every variant needs one value per option name, and no two variants
 * may have the same combination. Returns an empty list when fine (or when the product has no options).
 */
export function variantOptionProblems(optionNames: string[], variants: Pick<ProductVariant, 'label' | 'options'>[]): string[] {
  if (optionNames.length === 0) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const v of variants) {
    const opts = v.options ?? [];
    if (opts.length !== optionNames.length || opts.some((o) => !o.trim())) {
      out.push(`varian "${variantDisplayLabel(v)}" belum punya isian untuk semua pilihan (${optionNames.join(', ')})`);
      continue;
    }
    const k = opts.map((o) => o.trim().toLowerCase()).join('\u0000');
    if (seen.has(k)) out.push(`kombinasi "${opts.join(' / ')}" dipakai lebih dari satu varian`);
    seen.add(k);
  }
  return out;
}

export const productVariantSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/),
  label: text(80).pipe(z.string().min(1, 'Nama varian wajib diisi')),
  priceJpy: z.coerce.number().int().min(0).max(10_000_000),
  /** Shipping weight per unit including packaging, kg. */
  weightKg: z.coerce.number().min(0).max(100),
  /** Packed size per unit, cm (optional). When set, cargo uses max(actual, volumetric) weight like regular orders. */
  lengthCm: z.coerce.number().min(0).max(300).nullable().default(null),
  widthCm: z.coerce.number().min(0).max(300).nullable().default(null),
  heightCm: z.coerce.number().min(0).max(300).nullable().default(null),
  /** null = not limited (new goods bought on demand); a number for one-off items such as second-hand. */
  stock: z.coerce.number().int().min(0).max(9999).nullable().default(null),
  /** One value per product option, in the order of the product's optionNames (e.g. ["Hitam", "M"]). Empty = simple variant. */
  options: z.array(text(60).pipe(z.string().min(1, 'Pilihan varian wajib diisi'))).max(MAX_PRODUCT_OPTIONS).default([]),
  /** Photos of this variant (shown when it is picked), in the product's Storage folder. Empty = the product's photos. */
  imagePaths: z.array(z.string().regex(productImagePathPattern)).max(MAX_VARIANT_PHOTOS).default([]),
});
export type ProductVariant = z.output<typeof productVariantSchema>;

export const productUpdateSchema = z
  .object({
    name: text(200).pipe(z.string().min(2, 'Nama produk wajib diisi')),
    description: optionalText(5000),
    shopCategory: z.enum(SHOP_CATEGORIES),
    /** Pricing category key (markup rule), optional. */
    category: optionalText(50),
    storeName: optionalText(100),
    sourceUrl: z.string().max(2000).nullable(),
    sourceType: z.enum(['online', 'offline']),
    domesticShippingJpy: z.coerce.number().int().min(0).max(100_000),
    imagePaths: z.array(z.string().regex(productImagePathPattern)).max(10),
    /** Option group names, e.g. ["Warna", "Ukuran"]; empty for products with simple variants. */
    optionNames: z.array(text(30).pipe(z.string().min(1, 'Nama pilihan wajib diisi'))).max(MAX_PRODUCT_OPTIONS),
    variants: z
      .array(productVariantSchema)
      .min(1, 'Minimal satu varian')
      .max(MAX_VARIANTS)
      .refine((vs) => new Set(vs.map((v) => v.id)).size === vs.length, 'ID varian tidak boleh sama'),
    adminNotes: optionalText(2000),
    featured: z.boolean(),
    /** Can be unboxed and repacked flat (bags, watches without a box): offered with Hemat shipping. */
    allowHemat: z.boolean(),
  })
  // no defaults above: .partial() would otherwise fill them in and overwrite fields the form did not send
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Tidak ada perubahan');

export const productStatusSchema = z.object({ status: z.enum(PRODUCT_LISTING_STATUSES) });

export const productImportSchema = z.object({
  url: z
    .string()
    .max(2000)
    .superRefine((v, ctx) => {
      const r = checkImportUrl(v);
      if (!r.ok) ctx.addIssue({ code: 'custom', message: r.reason });
    })
    .transform((v) => (checkImportUrl(v) as { ok: true; url: string }).url),
});

/**
 * Product page captured in the admin's own browser ("Kirim ke Sora" bookmark), for shops that block servers.
 * `html` holds only the page's <title>, meta tags and JSON-LD; `pageText` is visible text for the AI.
 */
export const productCaptureSchema = productImportSchema.extend({
  html: z.string().max(300_000).default(''),
  name: z.string().max(500).default(''),
  priceJpy: z.coerce.number().int().min(0).max(10_000_000).nullable().default(null),
  imageUrls: z
    .array(z.string().max(2000).regex(/^https:\/\//, 'Foto harus https'))
    .max(20)
    .default([]),
  /** Stock as the page shows it (Yodobashi); null when the bookmark could not tell. */
  available: z.boolean().nullable().default(null),
  pageText: z.string().max(12_000).default(''),
  /** The page's product details / spec table (Amazon "Product Details", 登録情報), where weight and size are read first. */
  specText: z.string().max(4_000).default(''),
  /** Variants read by the bookmark (Amazon: each colour/size page opened in the admin's browser). */
  variants: z
    .object({
      optionNames: z.array(z.string().max(60)).max(MAX_PRODUCT_OPTIONS).default([]),
      /** How many variants the page has (the bookmark reads at most 30). */
      total: z.coerce.number().int().min(0).max(10_000).optional(),
      items: z
        .array(
          z.object({
            key: z.string().max(40),
            options: z.array(z.string().max(120)).max(MAX_PRODUCT_OPTIONS).default([]),
            priceJpy: z.coerce.number().int().min(0).max(10_000_000).nullable().default(null),
            imageUrls: z
              .array(z.string().max(2000).regex(/^https:\/\//, 'Foto harus https'))
              .max(12)
              .default([]),
            available: z.boolean().nullable().default(null),
            /** That variant's own product details (each Amazon variant has its own weight and size). */
            specText: z.string().max(2_000).default(''),
          }),
        )
        .max(60)
        .default([]),
    })
    .nullable()
    .default(null),
});
export type ProductCapture = z.output<typeof productCaptureSchema>;

export const productManualCreateSchema = z.object({
  name: optionalText(200),
  storeName: optionalText(100),
});

export const cartLineSchema = z.object({
  productId: z.string().regex(/^[A-Za-z0-9]{6,64}$/),
  variantId: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/),
  quantity: z.coerce.number().int().min(1).max(20),
});
export type CartLine = z.output<typeof cartLineSchema>;

export const storeCartSchema = z.object({
  items: z.array(cartLineSchema).min(1, 'Keranjang kosong').max(30, 'Maksimal 30 barang per pesanan'),
  shippingMode: z.enum(['hemat', 'langsung']).default('langsung'),
});

export const storeCheckoutSchema = storeCartSchema.extend({
  customerNotes: optionalText(1000),
  /** Total the shopper saw; checkout fails if prices changed since, so nobody pays a surprise amount. */
  expectedTotalIdr: z.coerce.number().int().min(0).optional(),
});

/** Pricing inputs of one sellable variant. */
export interface StorePriceInput {
  priceJpy: number;
  weightKg: number;
  lengthCm?: number | null;
  widthCm?: number | null;
  heightCm?: number | null;
  domesticShippingJpy: number;
  category?: string | null;
}

/** Packed size of a variant when all three sides are filled in, else null. */
export function variantDimensions(v: Pick<StorePriceInput, 'lengthCm' | 'widthCm' | 'heightCm'>): Dimensions | null {
  const { lengthCm, widthCm, heightCm } = v;
  if (!(lengthCm && widthCm && heightCm && lengthCm > 0 && widthCm > 0 && heightCm > 0)) return null;
  return { lengthCm, widthCm, heightCm };
}

/**
 * Weight cargo is charged on for one unit (not rounded). Langsung: the larger of actual and volumetric weight.
 * Hemat: actual weight only (repacked; packing allowance and minimum are settled per order in the cart).
 */
export function storeBillableKg(
  v: Pick<StorePriceInput, 'weightKg' | 'lengthCm' | 'widthCm' | 'heightCm'>,
  cargo: Pick<CargoSettings, 'volumetricDivisor'>,
  mode: ShippingMode = 'langsung',
): number {
  if (mode === 'hemat') return v.weightKg;
  const d = variantDimensions(v);
  const vol = d && cargo.volumetricDivisor > 0 ? volumetricWeight(d, cargo.volumetricDivisor) : 0;
  return Math.round(Math.max(v.weightKg, vol) * 1000) / 1000;
}

/**
 * Total price shown on the product page for ONE unit: item + markup (tier, per unit) + Japan domestic shipping
 * + cargo for its own weight (the larger of actual and volumetric), rounded like quotations. Cargo rounding to whole kg and the per-order minimum
 * are settled in the cart (storeQuote), where they are shown as their own line.
 */
export function storeUnitPrice(p: StorePriceInput, pricing: PricingSettings, cargo: CargoSettings, mode: ShippingMode = 'langsung'): number {
  const line = priceProductLine({ priceJpy: p.priceJpy, quantity: 1, category: p.category || null }, pricing);
  const domestic = Math.ceil(p.domesticShippingJpy * quotationRate(pricing));
  const cargoIdr = Math.ceil(storeBillableKg(p, cargo, mode) * cargo.customerTariffPerKg);
  return roundUpTo(line.totalIdr + domestic + cargoIdr, pricing.roundingIdr);
}

export interface StoreQuoteLine extends StorePriceInput {
  productId: string;
  variantId: string;
  name: string;
  quantity: number;
}

export interface StoreQuote {
  quote: QuoteResult;
  /** Sum of the product-page prices × quantity. */
  listedTotalIdr: number;
  /** quote total − listed total − repack fee: cargo rounding, per-order minimum, Hemat packing allowance, price rounding. */
  cargoAdjustmentIdr: number;
  /** Sum of billable weight per unit × quantity, before rounding (Hemat: actual weight, no packing allowance). */
  totalWeightKg: number;
  /** Hemat repack fee for the order; 0 for Langsung. */
  repackFeeIdr: number;
}

/** Builds the order's quotation from cart lines with the regular quotation engine. */
export function storeQuote(
  lines: StoreQuoteLine[],
  pricing: PricingSettings,
  cargo: CargoSettings,
  policy: PaymentPolicy,
  mode: ShippingMode = 'langsung',
): StoreQuote {
  if (lines.length === 0) throw new Error('Keranjang kosong');
  const totalWeightKg = Math.round(lines.reduce((s, l) => s + storeBillableKg(l, cargo, mode) * l.quantity, 0) * 1000) / 1000;
  const domesticJpy = lines.reduce((s, l) => s + l.domesticShippingJpy * l.quantity, 0);
  const input: QuoteInput = {
    items: lines.map((l, i) => ({
      itemId: `${l.productId}:${l.variantId}`,
      position: i,
      name: l.name,
      quantity: l.quantity,
      priceJpy: l.priceJpy,
      category: l.category || null,
    })),
    extras: domesticJpy > 0 ? [{ label: 'Ongkir domestik Jepang', amountJpy: domesticJpy }] : [],
    cargo: { estimatedWeightKg: totalWeightKg, dimensions: null, mode },
    serviceChargeIdr: 0,
    serviceChargeLabel: '',
    adjustment: null,
  };
  const quote = buildQuotation(input, pricing, cargo, policy);
  const listedTotalIdr = lines.reduce((s, l) => s + storeUnitPrice(l, pricing, cargo, mode) * l.quantity, 0);
  const repackFeeIdr = quote.cargo?.repackFeeIdr ?? 0;
  return { quote, listedTotalIdr, cargoAdjustmentIdr: quote.totals.totalIdr - listedTotalIdr - repackFeeIdr, totalWeightKg, repackFeeIdr };
}

/** URL-safe slug from a product name plus a short unique suffix. */
export function productSlug(name: string, id: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return `${base || 'produk'}-${id.slice(0, 6).toLowerCase()}`;
}

/** Public catalog card / detail shapes returned by the API (no JPY, no source link or store name, no internal notes). */
export interface StoreProductCard {
  id: string;
  slug: string;
  name: string;
  shopCategory: ShopCategory;
  imagePath: string | null;
  fromPriceIdr: number;
  /** Lowest Hemat price when the product can ship Hemat and Hemat is on; else null. */
  fromHematPriceIdr: number | null;
  /** Number of variants, so the card can say "5 pilihan". */
  variantCount: number;
  soldOut: boolean;
  featured: boolean;
}

export interface StoreVariantView {
  id: string;
  label: string;
  /** One value per product option (same order as StoreProductDetail.optionNames); empty for simple variants. */
  options: string[];
  /** This variant's own photos; empty = use the product photos. */
  imagePaths: string[];
  priceIdr: number;
  /** Price with Hemat shipping (actual weight); null when not offered. */
  hematPriceIdr: number | null;
  weightKg: number;
  /** Weight cargo is charged on per unit: the larger of actual and volumetric. */
  billableKg: number;
  available: boolean;
  /** Only when stock is limited and low (≤ 5). */
  stockLeft: number | null;
}

export interface StoreProductDetail extends Omit<StoreProductCard, 'imagePath' | 'fromPriceIdr' | 'fromHematPriceIdr' | 'variantCount'> {
  description: string;
  imagePaths: string[];
  /** Option group names ("Warna", "Ukuran"); empty when variants are a simple list. */
  optionNames: string[];
  variants: StoreVariantView[];
  cargoTariffPerKg: number;
  minChargeableKg: number;
  /** Customer-facing rounding rule, from describeWeightRule(). Missing from an older API. */
  weightRule?: string;
  /** Hemat terms when this product can ship Hemat; null otherwise. */
  hemat?: { etaText: string; weightRule: string } | null;
  langsungEtaText?: string;
}

export interface StoreQuoteView {
  lines: { productId: string; variantId: string; name: string; quantity: number; unitPriceIdr: number; lineTotalIdr: number }[];
  listedTotalIdr: number;
  totalWeightKg: number;
  chargeableKg: number;
  cargoAdjustmentIdr: number;
  /** Customer-facing rounding rule, from describeWeightRule(). Missing from an older API. */
  weightRule?: string;
  /** Mode this breakdown is for. */
  shippingMode?: ShippingMode;
  repackFeeIdr?: number;
  /** Totals for each shipping mode, so the cart can show both; hemat null when not offered. */
  options?: { langsung: { totalIdr: number; etaText: string }; hemat: { totalIdr: number; etaText: string } | null };
  /** Names of cart products that cannot ship Hemat (Hemat is on but blocked by these). */
  hematBlockedBy?: string[];
  totalIdr: number;
  problems: { productId: string; variantId: string; message: string }[];
}
