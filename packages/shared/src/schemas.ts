import { z } from 'zod';
import { ORDER_STATUSES, PRODUCT_STATUSES, CUSTOMER_STATUSES } from './status';
import { STAFF_ROLES } from './roles';

/** Removes control characters and trims. React escapes output; this keeps stored data clean. */
export function cleanText(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

export const text = (max: number) => z.string().max(max * 2).transform(cleanText).pipe(z.string().max(max));
export const optionalText = (max: number) =>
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
  /** auto (default when missing): API updates referenceRate once a day; manual: admin types it. */
  rateMode: z.enum(['auto', 'manual']).optional(),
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
  underchargePolicy: z.enum(['keep_quote', 'credit_difference']).default('keep_quote'),
  hematEnabled: z.boolean().default(false),
  hematMinChargeableKg: z.coerce.number().min(0).max(1000).default(0.5),
  hematRoundingStepKg: z.coerce.number().positive().max(10).default(0.1),
  hematPackingAllowancePercent: z.coerce.number().min(0).max(100).default(10),
  hematPackingAllowanceMinKg: z.coerce.number().min(0).max(10).default(0.1),
  repackFeeIdr: z.coerce.number().int().min(0).max(10_000_000).default(0),
  hematEtaText: z.string().trim().max(40).default('4–6 minggu'),
  langsungEtaText: z.string().trim().max(40).default('sekitar 2 minggu'),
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
      /** Offer Hemat (repack) next to Langsung, when Hemat is switched on in cargo settings. */
      allowHemat: z.boolean().default(true),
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

export const quotationAcceptSchema = z.object({
  shippingMode: z.enum(['hemat', 'langsung']).default('langsung'),
});

export const quotationRejectSchema = z.object({
  reason: optionalText(500),
});

export const paymentProofPathPattern = /^payments\/[A-Za-z0-9]{6,128}\/[A-Za-z0-9._-]{1,128}$/;

export const paymentSubmitSchema = z.object({
  /** order = the quotation payment; extra_charge = cargo difference after weighing. */
  purpose: z.enum(['order', 'extra_charge']).default('order'),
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

// ---------- Phase 3: operations ----------

const jpy = z.coerce.number().int().min(0).max(100_000_000);
const isoDate = z.string().max(40).refine((v) => !Number.isNaN(Date.parse(v)), 'Tanggal tidak valid');
export const warehousePhotoPathPattern = /^warehouse(-internal)?\/[A-Za-z0-9]{6,128}\/[A-Za-z0-9._-]{1,128}$/;
export const receiptPathPattern = /^receipts\/[A-Za-z0-9]{6,128}\/[A-Za-z0-9._-]{1,128}$/;

export const purchaseInputSchema = z.object({
  purchasedAt: isoDate,
  unitPriceJpy: jpy,
  quantity: z.coerce.number().int().min(1).max(99),
  domesticShippingJpy: jpy.default(0),
  taxJpy: jpy.default(0),
  /** IDR per JPY actually paid (card/wise rate). */
  rate: z.coerce.number().positive().max(10_000),
  store: optionalText(100),
  jpTrackingNo: optionalText(100),
  receiptPath: z.string().regex(receiptPathPattern).or(z.literal('')).default(''),
  note: optionalText(500),
});

export const outOfStockSchema = z.object({ note: optionalText(500) });

export const receiveItemSchema = z.object({
  photoPaths: z.array(z.string().regex(warehousePhotoPathPattern)).max(6).default([]),
  note: optionalText(500),
});

export const inspectItemSchema = z.object({
  result: z.enum(['ok', 'issue']),
  note: optionalText(1000),
  photoPaths: z.array(z.string().regex(warehousePhotoPathPattern)).max(6).default([]),
}).refine((v) => v.result === 'ok' || v.note.length >= 3, { message: 'Jelaskan masalahnya', path: ['note'] });

export const ISSUE_DECISIONS = ['ship_as_is', 'return_to_store', 'refund'] as const;
export type IssueDecision = (typeof ISSUE_DECISIONS)[number];
export const ISSUE_DECISION_LABELS: Record<IssueDecision, string> = {
  ship_as_is: 'Kirim apa adanya',
  return_to_store: 'Retur ke toko',
  refund: 'Refund',
};
export const issueResolutionSchema = z.object({
  decision: z.enum(ISSUE_DECISIONS),
  note: optionalText(500),
});

export const weighOrderSchema = z.object({
  weightKg: z.coerce.number().positive().max(500),
  dimensions: z
    .object({
      lengthCm: z.coerce.number().positive().max(500),
      widthCm: z.coerce.number().positive().max(500),
      heightCm: z.coerce.number().positive().max(500),
    })
    .nullable()
    .default(null),
  photoPaths: z.array(z.string().regex(warehousePhotoPathPattern)).max(6).default([]),
  note: optionalText(500),
});

export const extraChargeDecisionSchema = z.object({ reason: optionalText(500) });
export const extraChargeWaiveSchema = z.object({ reason: text(500).pipe(z.string().min(5, 'Alasan wajib diisi')) });

export const SHIPMENT_STATUSES = ['preparing', 'departed', 'arrived_id', 'customs_cleared'] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];
export const SHIPMENT_STATUS_LABELS: Record<ShipmentStatus, string> = {
  preparing: 'Disiapkan',
  departed: 'Berangkat',
  arrived_id: 'Tiba di Indonesia',
  customs_cleared: 'Selesai bea cukai',
};

export const shipmentCreateSchema = z.object({
  partnerRef: optionalText(100),
  note: optionalText(500),
});
export const shipmentOrderSchema = z.object({ orderId: z.string().min(1).max(64) });
export const shipmentStatusSchema = z.object({
  to: z.enum(['departed', 'arrived_id', 'customs_cleared']),
  note: optionalText(500),
});
export const shipmentCostSchema = z.object({
  amountIdr: z.coerce.number().int().positive().max(10_000_000_000),
  kind: z.enum(['cargo', 'customs', 'other']).default('cargo'),
  invoiceRef: optionalText(100),
  note: optionalText(500),
});
export const courierSchema = z.object({
  courier: text(60).pipe(z.string().min(2, 'Isi nama kurir')),
  trackingNo: optionalText(100),
  note: optionalText(500),
});

// ---------- Phase 4: finance ----------

export const refundProofPathPattern = /^refunds\/[A-Za-z0-9]{6,128}\/[A-Za-z0-9._-]{1,128}$/;
export const expenseReceiptPathPattern = /^expenses\/[0-9]{4}\/[A-Za-z0-9._-]{1,128}$/;

export const refundInputSchema = z.object({
  amountIdr: z.coerce.number().int().positive().max(10_000_000_000),
  reason: text(500).pipe(z.string().min(3, 'Alasan refund wajib diisi')),
  paidAt: isoDate,
  bankName: optionalText(60),
  accountName: optionalText(100),
  accountNumber: optionalText(60),
  proofPath: z.string().regex(refundProofPathPattern).or(z.literal('')).default(''),
  note: optionalText(500),
});

export const financeSettingsSchema = z.object({
  expenseCategories: z
    .array(z.object({ id: z.string().regex(/^[a-z0-9_-]{1,40}$/), label: text(60).pipe(z.string().min(1)), active: z.boolean().default(true) }))
    .min(1)
    .max(50),
  /** Decision #14: when revenue is recognised. */
  revenueRecognition: z.enum(['delivered']).default('delivered'),
});
export type FinanceSettings = z.output<typeof financeSettingsSchema>;

export const expenseInputSchema = z.object({
  date: isoDate,
  categoryId: z.string().regex(/^[a-z0-9_-]{1,40}$/),
  amountIdr: z.coerce.number().int().positive().max(10_000_000_000),
  description: text(300).pipe(z.string().min(3, 'Isi keterangan')),
  vendor: optionalText(100),
  receiptPath: z.string().regex(expenseReceiptPathPattern).or(z.literal('')).default(''),
});

export const expenseVoidSchema = z.object({ reason: text(500).pipe(z.string().min(5, 'Alasan wajib diisi')) });

export const periodSchema = z.object({
  from: isoDate,
  to: isoDate,
});
