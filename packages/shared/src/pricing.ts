/**
 * Pricing engine. Pure functions only: every number comes from settings passed in.
 * No business values are defined here — see the seed script for the initial configuration.
 */

export interface MarkupTier {
  /** Tier applies when the base amount (IDR) is >= minIdr. The tier with the highest matching minIdr wins. */
  minIdr: number;
  markupPercent: number;
}

export interface CategoryRule {
  id: string;
  /** Category key chosen by admins on a product, e.g. "electronics". */
  category: string;
  label: string;
  markupPercent: number;
  /** Overrides the global minimum markup when set. */
  minMarkupIdr?: number | null;
}

export type TierBasis = 'line' | 'unit';

export interface PricingSettings {
  referenceRate: number;
  rateBuffer: number;
  /** 'auto' (also when missing): the API updates referenceRate daily. 'manual': admin sets it. */
  rateMode?: 'auto' | 'manual';
  quotationValidityHours: number;
  tiers: MarkupTier[];
  minMarkupIdr: number;
  /** Whether tiers and the minimum markup apply to the line total (price x qty) or per unit. */
  tierBasis: TierBasis;
  categoryRules: CategoryRule[];
  /** Customer-facing amounts are rounded up to a multiple of this (1 = no rounding). */
  roundingIdr: number;
}

export type WeightRounding = 'ceil' | 'none';

export interface CargoSettings {
  customerTariffPerKg: number;
  internalCostPerKg: number;
  volumetricDivisor: number;
  weightRounding: WeightRounding;
  /** Langsung rounding step, in kg (1 = next whole kg, 0.5 = next half kg). Hemat has its own (hematRoundingStepKg). */
  roundingStepKg: number;
  minChargeableKg: number;
  varianceTolerancePercent: number;
  /** When the weighed cargo charge is lower than quoted beyond tolerance: keep the quote, or credit the difference. */
  underchargePolicy?: UnderchargePolicy;
  /**
   * "Hemat" shipping: the item is unboxed and repacked flat in Japan, charged on actual weight only
   * (packing material included), with its own minimum. Optional: documents saved before this existed
   * fall back to HEMAT_DEFAULTS, with Hemat switched off.
   */
  hematEnabled?: boolean;
  hematMinChargeableKg?: number;
  /** Rounding step for Hemat, in kg (Langsung uses roundingStepKg). */
  hematRoundingStepKg?: number;
  /** Added to the estimated weight on Hemat quotes for packing material: the larger of this percent and the minimum kg. */
  hematPackingAllowancePercent?: number;
  hematPackingAllowanceMinKg?: number;
  /** Repack fee per Hemat order (IDR). */
  repackFeeIdr?: number;
  hematEtaText?: string;
  langsungEtaText?: string;
}

/** hemat = repacked, actual weight only; langsung = shipped as-is to the agent, volumetric weight applies. */
export const SHIPPING_MODES = ['hemat', 'langsung'] as const;
export type ShippingMode = (typeof SHIPPING_MODES)[number];
export const SHIPPING_MODE_LABEL: Record<ShippingMode, string> = { hemat: 'Hemat', langsung: 'Langsung' };

export const HEMAT_DEFAULTS = {
  hematEnabled: false,
  hematMinChargeableKg: 0.5,
  hematRoundingStepKg: 0.1,
  hematPackingAllowancePercent: 10,
  hematPackingAllowanceMinKg: 0.1,
  repackFeeIdr: 0,
  hematEtaText: '4–6 minggu',
  langsungEtaText: 'sekitar 2 minggu',
} as const;

export interface HematRules {
  hematEnabled: boolean;
  hematMinChargeableKg: number;
  hematRoundingStepKg: number;
  hematPackingAllowancePercent: number;
  hematPackingAllowanceMinKg: number;
  repackFeeIdr: number;
  hematEtaText: string;
  langsungEtaText: string;
}

/** Hemat settings with defaults filled in. */
export function hematRules(c: Partial<Pick<CargoSettings, keyof typeof HEMAT_DEFAULTS>>): HematRules {
  return {
    hematEnabled: c.hematEnabled ?? HEMAT_DEFAULTS.hematEnabled,
    hematMinChargeableKg: c.hematMinChargeableKg ?? HEMAT_DEFAULTS.hematMinChargeableKg,
    hematRoundingStepKg: c.hematRoundingStepKg || HEMAT_DEFAULTS.hematRoundingStepKg,
    hematPackingAllowancePercent: c.hematPackingAllowancePercent ?? HEMAT_DEFAULTS.hematPackingAllowancePercent,
    hematPackingAllowanceMinKg: c.hematPackingAllowanceMinKg ?? HEMAT_DEFAULTS.hematPackingAllowanceMinKg,
    repackFeeIdr: c.repackFeeIdr ?? HEMAT_DEFAULTS.repackFeeIdr,
    hematEtaText: c.hematEtaText || HEMAT_DEFAULTS.hematEtaText,
    langsungEtaText: c.langsungEtaText || HEMAT_DEFAULTS.langsungEtaText,
  };
}

export type UnderchargePolicy = 'keep_quote' | 'credit_difference';

export function quotationRate(s: Pick<PricingSettings, 'referenceRate' | 'rateBuffer'>): number {
  return s.referenceRate + s.rateBuffer;
}

/** Settings saved before the auto/manual switch existed count as automatic. */
export function isAutoRate(s: Pick<PricingSettings, 'rateMode'>): boolean {
  return s.rateMode !== 'manual';
}

export function roundUpTo(amount: number, step: number): number {
  if (!step || step <= 1) return Math.ceil(amount);
  return Math.ceil(amount / step) * step;
}

export function selectTier(amountIdr: number, tiers: MarkupTier[]): MarkupTier | undefined {
  const sorted = [...tiers].sort((a, b) => a.minIdr - b.minIdr);
  let match: MarkupTier | undefined;
  for (const tier of sorted) {
    if (amountIdr >= tier.minIdr) match = tier;
  }
  return match;
}

export interface ProductLineInput {
  priceJpy: number;
  quantity: number;
  category?: string | null;
}

export interface ProductLinePrice {
  rate: number;
  unitPriceIdr: number;
  productIdr: number;
  markupPercent: number;
  markupIdr: number;
  minMarkupApplied: boolean;
  source: 'tier' | 'category';
  categoryRuleId: string | null;
  totalIdr: number;
}

export function priceProductLine(input: ProductLineInput, s: PricingSettings): ProductLinePrice {
  if (!(input.priceJpy >= 0) || !(input.quantity >= 1)) {
    throw new Error('Harga JPY harus >= 0 dan jumlah >= 1');
  }
  const rate = quotationRate(s);
  const unitPriceIdr = Math.ceil(input.priceJpy * rate);
  const productIdr = unitPriceIdr * input.quantity;
  const units = s.tierBasis === 'unit' ? input.quantity : 1;
  const basisAmount = s.tierBasis === 'unit' ? unitPriceIdr : productIdr;

  const rule = input.category
    ? s.categoryRules.find((r) => r.category === input.category)
    : undefined;

  let markupPercent: number;
  let minMarkup = s.minMarkupIdr;
  if (rule) {
    markupPercent = rule.markupPercent;
    if (rule.minMarkupIdr != null) minMarkup = rule.minMarkupIdr;
  } else {
    const tier = selectTier(basisAmount, s.tiers);
    if (!tier) throw new Error('Tidak ada tier markup yang cocok; periksa setting harga');
    markupPercent = tier.markupPercent;
  }

  const percentMarkupPerBasis = Math.ceil((basisAmount * markupPercent) / 100);
  const markupPerBasis = Math.max(percentMarkupPerBasis, minMarkup);
  const rawMarkup = markupPerBasis * units;
  const rawTotal = productIdr + rawMarkup;
  const totalIdr = roundUpTo(rawTotal, s.roundingIdr);

  return {
    rate,
    unitPriceIdr,
    productIdr,
    markupPercent,
    // rounding difference is attributed to markup so totals always add up
    markupIdr: totalIdr - productIdr,
    minMarkupApplied: minMarkup > percentMarkupPerBasis,
    source: rule ? 'category' : 'tier',
    categoryRuleId: rule?.id ?? null,
    totalIdr,
  };
}

export interface Dimensions {
  lengthCm: number;
  widthCm: number;
  heightCm: number;
}

export interface ChargeableWeight {
  actualKg: number;
  volumetricKg: number;
  chargeableKg: number;
}

export function volumetricWeight(d: Dimensions, divisor: number): number {
  if (divisor <= 0) throw new Error('Pembagi volumetrik harus > 0');
  return (d.lengthCm * d.widthCm * d.heightCm) / divisor;
}

type WeightRules = Pick<CargoSettings, 'volumetricDivisor' | 'weightRounding' | 'roundingStepKg' | 'minChargeableKg' | 'hematMinChargeableKg' | 'hematRoundingStepKg'>;

/**
 * Langsung (default): the larger of actual and volumetric weight, rounded per roundingStepKg, at least minChargeableKg.
 * Hemat: actual weight only (the parcel is repacked, packing included), rounded per hematRoundingStepKg,
 * at least hematMinChargeableKg.
 */
export function chargeableWeight(actualKg: number, d: Dimensions | null, c: WeightRules, mode: ShippingMode = 'langsung'): ChargeableWeight {
  const volumetricKg = d ? volumetricWeight(d, c.volumetricDivisor) : 0;
  let kg = mode === 'hemat' ? actualKg : Math.max(actualKg, volumetricKg);
  if (c.weightRounding === 'ceil') {
    const step = roundingStepFor(c, mode);
    // small epsilon avoids 2.0000000001 rounding up to 3
    kg = Math.ceil(kg / step - 1e-9) * step;
  }
  kg = Math.max(kg, minChargeableFor(c, mode));
  return { actualKg, volumetricKg: round3(volumetricKg), chargeableKg: round3(kg) };
}

export function cargoCustomerCharge(chargeableKg: number, c: Pick<CargoSettings, 'customerTariffPerKg'>): number {
  return Math.ceil(chargeableKg * c.customerTariffPerKg);
}

/** Internal only. Never send to customer-facing clients. */
export function cargoInternalCost(chargeableKg: number, c: Pick<CargoSettings, 'internalCostPerKg'>): number {
  return Math.ceil(chargeableKg * c.internalCostPerKg);
}

export type CargoVarianceOutcome = 'within_quote' | 'absorbed' | 'needs_customer_approval';

/**
 * Compares the actual cargo charge with the quoted estimate.
 * Lower actual: quote stands (difference retained). Up to tolerance: absorbed. Above: needs approval.
 */
export function cargoVariance(
  quotedIdr: number,
  actualIdr: number,
  c: Pick<CargoSettings, 'varianceTolerancePercent'>,
): { outcome: CargoVarianceOutcome; differenceIdr: number; differencePercent: number } {
  const differenceIdr = actualIdr - quotedIdr;
  const differencePercent = quotedIdr > 0 ? (differenceIdr / quotedIdr) * 100 : actualIdr > 0 ? Infinity : 0;
  let outcome: CargoVarianceOutcome = 'within_quote';
  if (differenceIdr > 0) {
    outcome = differencePercent <= c.varianceTolerancePercent ? 'absorbed' : 'needs_customer_approval';
  }
  return { outcome, differenceIdr, differencePercent: round3(differencePercent) };
}

export type CargoSettlementOutcome = 'within_tolerance' | 'extra_charge' | 'credit';

/**
 * Decides what happens after the order is weighed (decision #2, basis: customer cargo charge).
 * Within ±tolerance: nothing. Higher beyond tolerance: customer approves and pays the full difference.
 * Lower beyond tolerance: the quote stands (decision #1: the difference stays as margin), unless the policy
 * is set to credit the difference back to the customer.
 */
export function cargoSettlement(
  quotedIdr: number,
  actualIdr: number,
  c: Pick<CargoSettings, 'varianceTolerancePercent' | 'underchargePolicy'>,
): { outcome: CargoSettlementOutcome; differenceIdr: number; differencePercent: number; amountIdr: number } {
  const differenceIdr = actualIdr - quotedIdr;
  const differencePercent = quotedIdr > 0 ? round3((differenceIdr / quotedIdr) * 100) : actualIdr > 0 ? 100 : 0;
  const beyond = quotedIdr > 0 ? Math.abs(differenceIdr) > (quotedIdr * c.varianceTolerancePercent) / 100 : differenceIdr !== 0;
  if (!beyond || differenceIdr === 0) return { outcome: 'within_tolerance', differenceIdr, differencePercent, amountIdr: 0 };
  if (differenceIdr > 0) return { outcome: 'extra_charge', differenceIdr, differencePercent, amountIdr: differenceIdr };
  if ((c.underchargePolicy ?? 'keep_quote') === 'keep_quote') {
    return { outcome: 'within_tolerance', differenceIdr, differencePercent, amountIdr: 0 };
  }
  return { outcome: 'credit', differenceIdr, differencePercent, amountIdr: -differenceIdr };
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Validation of settings shape beyond types: tier sanity. Returns a list of problems (empty = ok). */
export function validatePricingSettings(s: PricingSettings): string[] {
  const errors: string[] = [];
  if (s.tiers.length === 0) errors.push('Minimal satu tier markup');
  if (!s.tiers.some((t) => t.minIdr === 0)) errors.push('Harus ada tier yang dimulai dari Rp0');
  const mins = s.tiers.map((t) => t.minIdr);
  if (new Set(mins).size !== mins.length) errors.push('Batas bawah tier tidak boleh sama');
  const cats = s.categoryRules.map((r) => r.category);
  if (new Set(cats).size !== cats.length) errors.push('Kategori tidak boleh ganda');
  return errors;
}

function kgText(n: number): string {
  return `${n.toLocaleString('id-ID', { maximumFractionDigits: 3 })} kg`;
}

/**
 * Customer-facing wording of the weight rounding rule, e.g. "dibulatkan ke atas per 0,1 kg, minimum 0,5 kg per pesanan".
 * Built from settings so the text never disagrees with what is charged.
 */
export function describeWeightRule(
  c: Pick<CargoSettings, 'weightRounding' | 'roundingStepKg' | 'minChargeableKg' | 'hematMinChargeableKg' | 'hematRoundingStepKg'>,
  mode: ShippingMode = 'langsung',
): string {
  const parts: string[] = [];
  if (c.weightRounding === 'ceil') parts.push(`dibulatkan ke atas per ${kgText(roundingStepFor(c, mode))}`);
  const min = minChargeableFor(c, mode);
  if (min > 0) parts.push(`minimum ${kgText(min)} per pesanan`);
  return parts.join(', ');
}

export function roundingStepFor(c: Pick<CargoSettings, 'roundingStepKg' | 'hematRoundingStepKg'>, mode: ShippingMode): number {
  const step = mode === 'hemat' ? (c.hematRoundingStepKg ?? HEMAT_DEFAULTS.hematRoundingStepKg) : c.roundingStepKg;
  return step > 0 ? step : 1;
}

export function minChargeableFor(c: Pick<CargoSettings, 'minChargeableKg' | 'hematMinChargeableKg'>, mode: ShippingMode): number {
  return mode === 'hemat' ? (c.hematMinChargeableKg ?? HEMAT_DEFAULTS.hematMinChargeableKg) : c.minChargeableKg;
}

/**
 * Weight used on a Hemat QUOTE: the item's estimated weight plus an allowance for packing material,
 * because the repacked parcel is weighed with its packing. Not used at weighing (the scale already includes it).
 */
export function hematQuotedKg(estimatedKg: number, c: Pick<CargoSettings, 'hematPackingAllowancePercent' | 'hematPackingAllowanceMinKg'>): number {
  const pct = c.hematPackingAllowancePercent ?? HEMAT_DEFAULTS.hematPackingAllowancePercent;
  const minKg = c.hematPackingAllowanceMinKg ?? HEMAT_DEFAULTS.hematPackingAllowanceMinKg;
  const allowance = Math.max((estimatedKg * pct) / 100, minKg);
  return Math.round((estimatedKg + allowance) * 1000) / 1000;
}

export interface CargoOption {
  mode: ShippingMode;
  /** Weight the charge is based on before rounding (Hemat: estimate + packing allowance). */
  basisKg: number;
  volumetricKg: number;
  chargeableKg: number;
  cargoIdr: number;
  /** Hemat only; 0 for Langsung. */
  repackFeeIdr: number;
  /** cargoIdr + repackFeeIdr */
  totalIdr: number;
  etaText: string;
}

/**
 * Prices one parcel both ways. Hemat is null when it is switched off in settings,
 * or when the item cannot be repacked (allowHemat false).
 */
export function cargoOptions(
  estimatedKg: number,
  d: Dimensions | null,
  c: CargoSettings,
  allowHemat = true,
): { langsung: CargoOption; hemat: CargoOption | null } {
  const h = hematRules(c);
  const lw = chargeableWeight(estimatedKg, d, c, 'langsung');
  const lCargo = cargoCustomerCharge(lw.chargeableKg, c);
  const langsung: CargoOption = {
    mode: 'langsung',
    basisKg: estimatedKg,
    volumetricKg: lw.volumetricKg,
    chargeableKg: lw.chargeableKg,
    cargoIdr: lCargo,
    repackFeeIdr: 0,
    totalIdr: lCargo,
    etaText: h.langsungEtaText,
  };
  if (!h.hematEnabled || !allowHemat) return { langsung, hemat: null };
  const basisKg = hematQuotedKg(estimatedKg, c);
  const hw = chargeableWeight(basisKg, null, c, 'hemat');
  const hCargo = cargoCustomerCharge(hw.chargeableKg, c);
  return {
    langsung,
    hemat: {
      mode: 'hemat',
      basisKg,
      volumetricKg: 0,
      chargeableKg: hw.chargeableKg,
      cargoIdr: hCargo,
      repackFeeIdr: h.repackFeeIdr,
      totalIdr: hCargo + h.repackFeeIdr,
      etaText: h.hematEtaText,
    },
  };
}
