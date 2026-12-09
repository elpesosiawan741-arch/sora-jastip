import { z } from 'zod';
import { ORDER_STATUSES, PRODUCT_STATUSES, CUSTOMER_STATUSES } from './status';
import { STAFF_ROLES } from './roles';

/** Removes control characters and trims. React escapes output; this keeps stored data clean. */
export function cleanText(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

const text = (max: number) => z.string().max(max * 2).transform(cleanText).pipe(z.string().max(max));
const optionalText = (max: number) =>
  z
    .string()
    .max(max * 2)
    .optional()
    .nullable()
    .transform((v) => (v == null ? '' : cleanText(v)))
    .pipe(z.string().max(max));

/**
 * Product URLs are stored, never fetched by the backend in the MVP.
 * Still restrict to http(s) and public-looking hostnames so admins don't open odd links.
 */
export function checkProductUrl(raw: string): { ok: true; url: string } | { ok: false; reason: string } {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return { ok: false, reason: 'URL tidak valid' };
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { ok: false, reason: 'Hanya URL http/https' };
  if (u.username || u.password) return { ok: false, reason: 'URL tidak boleh berisi kredensial' };
  const host = u.hostname.toLowerCase();
  if (!host.includes('.') || host.endsWith('.local') || host.endsWith('.internal') || host === 'localhost') {
    return { ok: false, reason: 'Host URL tidak didukung' };
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith('[')) {
    return { ok: false, reason: 'URL berupa alamat IP tidak didukung' };
  }
  return { ok: true, url: u.toString() };
}

export const productUrlSchema = z
  .string()
  .max(2000)
  .superRefine((v, ctx) => {
    const r = checkProductUrl(v);
    if (!r.ok) ctx.addIssue({ code: 'custom', message: r.reason });
  })
  .transform((v) => (checkProductUrl(v) as { ok: true; url: string }).url);

/** Indonesian mobile numbers, normalised to 62xxxxxxxxxx. */
export function normalizeWhatsapp(raw: string): string | null {
  const digits = raw.replace(/[\s\-().]/g, '').replace(/^\+/, '');
  let n = digits;
  if (n.startsWith('0')) n = '62' + n.slice(1);
  if (n.startsWith('8')) n = '62' + n;
  if (!/^628\d{7,12}$/.test(n)) return null;
  return n;
}

export const whatsappSchema = z
  .string()
  .max(30)
  .transform((v, ctx) => {
    const n = normalizeWhatsapp(v);
    if (!n) {
      ctx.addIssue({ code: 'custom', message: 'Nomor WhatsApp tidak valid (contoh: 0812xxxxxxx)' });
      return z.NEVER;
    }
    return n;
  });

export const addressSchema = z.object({
  recipientName: optionalText(100),
  line1: optionalText(300),
  district: optionalText(100),
  city: optionalText(100),
  province: optionalText(100),
  postalCode: optionalText(10),
});
export type Address = z.infer<typeof addressSchema>;

export const profileInputSchema = z.object({
  name: text(100).pipe(z.string().min(2, 'Nama minimal 2 huruf')),
  whatsapp: whatsappSchema,
  address: addressSchema.optional(),
});
export type ProfileInput = z.input<typeof profileInputSchema>;

/** Storage path prefix a customer may reference in a request. */
export const requestImagePathPattern = /^requests\/[A-Za-z0-9]{6,128}\/[A-Za-z0-9._-]{1,128}$/;

export const orderItemInputSchema = z.object({
  url: productUrlSchema,
  name: optionalText(200),
  quantity: z.coerce.number().int().min(1).max(99),
  size: optionalText(100),
  color: optionalText(100),
  variation: optionalText(200),
  notes: optionalText(1000),
  imagePaths: z.array(z.string().regex(requestImagePathPattern)).max(3).default([]),
});
export type OrderItemInput = z.input<typeof orderItemInputSchema>;

export const createOrderSchema = z.object({
  items: z.array(orderItemInputSchema).min(1, 'Minimal satu produk').max(20, 'Maksimal 20 produk per request'),
  customerNotes: optionalText(1000),
});
export type CreateOrderInput = z.input<typeof createOrderSchema>;

export const adminItemUpdateSchema = z
  .object({
    name: optionalText(200),
    url: productUrlSchema,
    quantity: z.coerce.number().int().min(1).max(99),
    size: optionalText(100),
    color: optionalText(100),
    variation: optionalText(200),
    notes: optionalText(1000),
    priceJpy: z.coerce.number().int().min(0).max(100_000_000).nullable(),
    category: optionalText(50),
    marketplace: optionalText(100),
    productStatus: z.enum(PRODUCT_STATUSES),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Tidak ada perubahan');

export const statusChangeSchema = z.object({
  to: z.enum(ORDER_STATUSES),
  note: optionalText(1000),
  visibleToCustomer: z.boolean().default(true),
});

export const customerStatusSchema = z.object({
  status: z.enum(CUSTOMER_STATUSES),
  reason: optionalText(500),
});

const money = z.coerce.number().min(0).max(1_000_000_000);

export const pricingSettingsSchema = z.object({
  referenceRate: z.coerce.number().positive().max(10_000),
  rateBuffer: z.coerce.number().min(0).max(10_000),
  quotationValidityHours: z.coerce.number().int().min(1).max(24 * 30),
  tiers: z
    .array(z.object({ minIdr: money, markupPercent: z.coerce.number().min(0).max(500) }))
    .min(1)
    .max(20),
  minMarkupIdr: money,
  tierBasis: z.enum(['line', 'unit']),
  categoryRules: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9_-]{1,40}$/),
        category: z.string().regex(/^[a-z0-9_-]{1,50}$/, 'Kode kategori: huruf kecil, angka, - atau _'),
        label: text(60),
        markupPercent: z.coerce.number().min(0).max(500),
        minMarkupIdr: money.nullable().optional(),
      }),
    )
    .max(50),
  roundingIdr: z.coerce.number().int().min(1).max(100_000),
});

export const cargoSettingsSchema = z.object({
  customerTariffPerKg: money,
  internalCostPerKg: money,
  volumetricDivisor: z.coerce.number().positive().max(100_000),
  weightRounding: z.enum(['ceil', 'none']),
  roundingStepKg: z.coerce.number().positive().max(10),
  minChargeableKg: z.coerce.number().min(0).max(1000),
  varianceTolerancePercent: z.coerce.number().min(0).max(100),
});

export const PAYMENT_POLICIES = ['full_upfront', 'two_stage'] as const;
export type PaymentPolicy = (typeof PAYMENT_POLICIES)[number];

export const generalSettingsSchema = z.object({
  businessName: text(100),
  whatsappNumber: whatsappSchema,
  supportEmail: z.string().email().max(200).or(z.literal('')),
  customerSiteUrl: z.string().url().max(200).or(z.literal('')).default(''),
  paymentPolicy: z.enum(PAYMENT_POLICIES),
  paymentMethods: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9_-]{1,40}$/),
        type: z.enum(['bank_transfer', 'qris', 'ewallet', 'other']),
        label: text(60),
        accountName: optionalText(100),
        accountNumber: optionalText(60),
        instructions: optionalText(500),
        active: z.boolean(),
      }),
    )
    .max(10),
});

export const setRoleSchema = z.object({
  email: z.string().email().max(200),
  role: z.enum([...STAFF_ROLES, 'none'] as const),
});

export const pricingPreviewSchema = z.object({
  priceJpy: z.coerce.number().min(0).max(100_000_000),
  quantity: z.coerce.number().int().min(1).max(99),
  category: optionalText(50),
  weightKg: z.coerce.number().min(0).max(1000).optional(),
  lengthCm: z.coerce.number().min(0).max(1000).optional(),
  widthCm: z.coerce.number().min(0).max(1000).optional(),
  heightCm: z.coerce.number().min(0).max(1000).optional(),
});

const dims = z.object({
  lengthCm: z.coerce.number().positive().max(500),
  widthCm: z.coerce.number().positive().max(500),
  heightCm: z.coerce.number().positive().max(500),
});

export const quotationInputSchema = z.object({
  extras: z
    .array(z.object({ label: text(80).pipe(z.string().min(1)), amountJpy: z.coerce.number().int().min(0).max(10_000_000) }))
    .max(10)
    .default([]),
  cargo: z
    .object({
      estimatedWeightKg: z.coerce.number().positive().max(500),
      dimensions: dims.nullable().default(null),
      source: z.enum(['ai', 'manual', 'ai_edited']).default('manual'),
      aiEstimateId: z.string().max(64).nullable().default(null),
    })
    .nullable()
    .default(null),
  serviceChargeIdr: z.coerce.number().int().min(0).max(100_000_000).default(0),
  serviceChargeLabel: optionalText(80),
  adjustment: z
    .object({
      amountIdr: z.coerce.number().int().min(-1_000_000_000).max(1_000_000_000),
      reason: text(500).pipe(z.string().min(5, 'Alasan penyesuaian wajib diisi')),
    })
    .nullable()
    .default(null),
  customerMessage: optionalText(1000),
});
export type QuotationInput = z.input<typeof quotationInputSchema>;

export const quotationRejectSchema = z.object({
  reason: optionalText(500),
});

export const paymentProofPathPattern = /^payments\/[A-Za-z0-9]{6,128}\/[A-Za-z0-9._-]{1,128}$/;

export const paymentSubmitSchema = z.object({
  quotationId: z.string().min(1).max(64),
  methodId: z.string().min(1).max(40),
  amountIdr: z.coerce.number().int().positive().max(10_000_000_000),
  paidAt: z.string().max(40).refine((v) => !Number.isNaN(Date.parse(v)), 'Tanggal bayar tidak valid'),
  proofPath: z.string().regex(paymentProofPathPattern, 'Bukti bayar tidak valid'),
  senderName: optionalText(100),
  note: optionalText(500),
});

export const paymentVerifySchema = z.object({
  receivedAmountIdr: z.coerce.number().int().positive().max(10_000_000_000),
  note: optionalText(500),
});

export const paymentRejectSchema = z.object({
  reason: text(500).pipe(z.string().min(3, 'Alasan penolakan wajib diisi')),
});

export const aiEstimateRequestSchema = z.object({
  orderId: z.string().min(1).max(64),
});
