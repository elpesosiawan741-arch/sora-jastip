/**
 * Quotation builder. Pure: every number comes from the settings passed in, which are
 * snapshotted into the quotation document so later settings changes never alter it.
 */
import {
  cargoCustomerCharge,
  cargoInternalCost,
  chargeableWeight,
  hematQuotedKg,
  hematRules,
  priceProductLine,
  quotationRate,
  type CargoSettings,
  type Dimensions,
  type PricingSettings,
  type ShippingMode,
} from './pricing';
import type { PaymentPolicy } from './schemas';

export interface QuoteItemInput {
  itemId: string;
  position: number;
  name: string;
  quantity: number;
  priceJpy: number;
  category?: string | null;
}

/** Extra charges such as Japan domestic shipping or Japanese consumption tax: converted at the quote rate, no markup. */
export interface QuoteExtraInput {
  label: string;
  amountJpy: number;
}

export interface QuoteCargoInput {
  estimatedWeightKg: number;
  dimensions: Dimensions | null;
  /** Default langsung. Hemat: weight + packing allowance, no volumetric weight, plus the repack fee. */
  mode?: ShippingMode;
}

export interface QuoteAdjustmentInput {
  amountIdr: number; // may be negative
  reason: string;
}

export interface QuoteInput {
  items: QuoteItemInput[];
  extras: QuoteExtraInput[];
  cargo: QuoteCargoInput | null;
  serviceChargeIdr: number;
  serviceChargeLabel: string;
  adjustment: QuoteAdjustmentInput | null;
}

export interface QuoteLine {
  itemId: string;
  position: number;
  name: string;
  quantity: number;
  priceJpy: number;
  unitPriceIdr: number;
  productIdr: number;
  markupPercent: number;
  markupIdr: number;
  minMarkupApplied: boolean;
  markupSource: 'tier' | 'category';
  lineTotalIdr: number;
}

export interface QuoteExtraLine {
  label: string;
  amountJpy: number;
  amountIdr: number;
}

export interface QuoteCargoLine {
  estimatedWeightKg: number;
  dimensions: Dimensions | null;
  volumetricKg: number;
  chargeableKg: number;
  tariffPerKg: number;
  /** Cargo only; the 5% reweigh rule compares against this. */
  amountIdr: number;
  /** Missing on quotations made before Hemat existed = langsung. */
  mode?: ShippingMode;
  /** Hemat: estimated weight plus packing allowance, the weight the charge is based on. */
  quotedWeightKg?: number;
  /** Hemat repack fee; included in totals.cargoIdr. */
  repackFeeIdr?: number;
}

export interface QuoteTotals {
  productIdr: number;
  markupIdr: number;
  extrasIdr: number;
  cargoIdr: number;
  serviceIdr: number;
  adjustmentIdr: number;
  totalIdr: number;
  /** What the customer pays now under the payment policy. */
  dueNowIdr: number;
  /** Paid later (two-stage policy: cargo settlement after weighing). */
  dueLaterIdr: number;
}

export interface QuoteResult {
  rate: number;
  lines: QuoteLine[];
  extras: QuoteExtraLine[];
  cargo: QuoteCargoLine | null;
  serviceCharge: { label: string; amountIdr: number } | null;
  adjustment: QuoteAdjustmentInput | null;
  totals: QuoteTotals;
  paymentPolicy: PaymentPolicy;
  /** Internal only: never stored on customer-readable documents. */
  internal: { cargoInternalCostIdr: number; cargoMarginIdr: number; productMarkupIdr: number };
}

export function buildQuotation(
  input: QuoteInput,
  pricing: PricingSettings,
  cargo: CargoSettings,
  paymentPolicy: PaymentPolicy,
): QuoteResult {
  if (input.items.length === 0) throw new Error('Penawaran harus berisi minimal satu produk');
  const rate = quotationRate(pricing);

  const lines: QuoteLine[] = input.items.map((it) => {
    const p = priceProductLine({ priceJpy: it.priceJpy, quantity: it.quantity, category: it.category }, pricing);
    return {
      itemId: it.itemId,
      position: it.position,
      name: it.name,
      quantity: it.quantity,
      priceJpy: it.priceJpy,
      unitPriceIdr: p.unitPriceIdr,
      productIdr: p.productIdr,
      markupPercent: p.markupPercent,
      markupIdr: p.markupIdr,
      minMarkupApplied: p.minMarkupApplied,
      markupSource: p.source,
      lineTotalIdr: p.totalIdr,
    };
  });

  const extras: QuoteExtraLine[] = input.extras
    .filter((e) => e.amountJpy > 0)
    .map((e) => ({ label: e.label, amountJpy: e.amountJpy, amountIdr: Math.ceil(e.amountJpy * rate) }));

  let cargoLine: QuoteCargoLine | null = null;
  let cargoInternal = 0;
  if (input.cargo && input.cargo.estimatedWeightKg > 0) {
    const mode = input.cargo.mode ?? 'langsung';
    const basisKg = mode === 'hemat' ? hematQuotedKg(input.cargo.estimatedWeightKg, cargo) : input.cargo.estimatedWeightKg;
    const w = chargeableWeight(basisKg, mode === 'hemat' ? null : input.cargo.dimensions, cargo, mode);
    cargoLine = {
      estimatedWeightKg: input.cargo.estimatedWeightKg,
      dimensions: input.cargo.dimensions,
      volumetricKg: w.volumetricKg,
      chargeableKg: w.chargeableKg,
      tariffPerKg: cargo.customerTariffPerKg,
      amountIdr: cargoCustomerCharge(w.chargeableKg, cargo),
      mode,
      ...(mode === 'hemat' ? { quotedWeightKg: basisKg, repackFeeIdr: hematRules(cargo).repackFeeIdr } : {}),
    };
    cargoInternal = cargoInternalCost(w.chargeableKg, cargo);
  }

  const productIdr = sum(lines.map((l) => l.productIdr));
  const markupIdr = sum(lines.map((l) => l.markupIdr));
  const extrasIdr = sum(extras.map((e) => e.amountIdr));
  const cargoIdr = (cargoLine?.amountIdr ?? 0) + (cargoLine?.repackFeeIdr ?? 0);
  const serviceIdr = Math.max(0, Math.round(input.serviceChargeIdr || 0));
  const adjustmentIdr = input.adjustment ? Math.round(input.adjustment.amountIdr) : 0;
  const totalIdr = productIdr + markupIdr + extrasIdr + cargoIdr + serviceIdr + adjustmentIdr;
  if (totalIdr <= 0) throw new Error('Total penawaran harus lebih dari Rp0');

  const dueLaterIdr = paymentPolicy === 'two_stage' ? cargoIdr : 0;

  return {
    rate,
    lines,
    extras,
    cargo: cargoLine,
    serviceCharge: serviceIdr > 0 ? { label: input.serviceChargeLabel || 'Biaya layanan', amountIdr: serviceIdr } : null,
    adjustment: input.adjustment && adjustmentIdr !== 0 ? { amountIdr: adjustmentIdr, reason: input.adjustment.reason } : null,
    totals: { productIdr, markupIdr, extrasIdr, cargoIdr, serviceIdr, adjustmentIdr, totalIdr, dueNowIdr: totalIdr - dueLaterIdr, dueLaterIdr },
    paymentPolicy,
    internal: { cargoInternalCostIdr: cargoInternal, cargoMarginIdr: cargoIdr - cargoInternal, productMarkupIdr: markupIdr },
  };
}

function sum(ns: number[]): number {
  return ns.reduce((a, b) => a + b, 0);
}

export const QUOTATION_STATUSES = ['sent', 'accepted', 'rejected', 'expired', 'superseded', 'cancelled'] as const;
export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];

export const QUOTATION_STATUS_LABELS: Record<QuotationStatus, string> = {
  sent: 'Menunggu persetujuan',
  accepted: 'Disetujui',
  rejected: 'Ditolak',
  expired: 'Kedaluwarsa',
  superseded: 'Diganti penawaran baru',
  cancelled: 'Dibatalkan',
};

export const PAYMENT_STATUSES = ['submitted', 'verified', 'rejected', 'refunded', 'partially_refunded'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus | 'pending', string> = {
  pending: 'Belum dibayar',
  submitted: 'Menunggu verifikasi',
  verified: 'Terverifikasi',
  rejected: 'Ditolak',
  refunded: 'Dikembalikan',
  partially_refunded: 'Dikembalikan sebagian',
};

function kg(n: number): string {
  return `${n.toLocaleString('id-ID', { maximumFractionDigits: 2 })} kg`;
}

export interface CargoWeightText {
  /** One line, e.g. "Berat asli 1,75 kg · berat volume 3,46 kg (kardus 45 × 32 × 12 cm) → ditagih 4 kg × Rp 295.000/kg". */
  summary: string;
  /** Short explanation shown to customers when volume weight decides the charge; null otherwise. */
  note: string | null;
}

/**
 * Customer-facing explanation of how the cargo weight was chosen. Says plainly when the
 * volume (box size) weight, not the scale weight, decided the charge.
 */
export function describeCargoWeight(
  c: Pick<QuoteCargoLine, 'estimatedWeightKg' | 'dimensions' | 'chargeableKg'> & { volumetricKg?: number; mode?: ShippingMode; quotedWeightKg?: number },
  tariffText?: string,
): CargoWeightText {
  if (c.mode === 'hemat') {
    const basis = c.quotedWeightKg ?? c.estimatedWeightKg;
    return {
      summary: `Hemat (repack): estimasi berat ${kg(c.estimatedWeightKg)}${basis > c.estimatedWeightKg ? ` + bahan packing = ${kg(basis)}` : ''} → ditagih ${kg(c.chargeableKg)}${tariffText ? ` × ${tariffText}` : ''} (dibulatkan ke atas)`,
      note: 'Barang dikeluarkan dari kardus toko dan dikemas ulang dengan rapat, jadi ongkir dihitung dari berat asli paket, bukan ukuran kardus.',
    };
  }
  const volumetricKg = c.volumetricKg ?? 0;
  const byVolume = c.dimensions != null && volumetricKg > c.estimatedWeightKg;
  const box = c.dimensions ? ` (kardus ${c.dimensions.lengthCm} × ${c.dimensions.widthCm} × ${c.dimensions.heightCm} cm)` : '';
  const tail = `ditagih ${kg(c.chargeableKg)}${tariffText ? ` × ${tariffText}` : ''}`;
  if (byVolume) {
    return {
      summary: `Berat asli ${kg(c.estimatedWeightKg)} · berat volume ${kg(volumetricKg)}${box} → ${tail}`,
      note:
        'Ongkir kargo udara dihitung dari yang lebih besar antara berat asli dan berat volume (ukuran kardus), lalu dibulatkan ke atas. ' +
        'Barang ini ringan tapi kardusnya cukup besar, jadi yang dipakai berat volume.',
    };
  }
  return { summary: `Estimasi berat ${kg(c.estimatedWeightKg)}${box} → ${tail} (dibulatkan ke atas)`, note: null };
}
