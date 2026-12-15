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
  /** Step for rounding up, in kg (1 = next whole kg, 0.5 = next half kg). */
  roundingStepKg: number;
  minChargeableKg: number;
  varianceTolerancePercent: number;
  /** When the weighed cargo charge is lower than quoted beyond tolerance: keep the quote, or credit the difference. */
  underchargePolicy?: UnderchargePolicy;
}

export type UnderchargePolicy = 'keep_quote' | 'credit_difference';

export function quotationRate(s: Pick<PricingSettings, 'referenceRate' | 'rateBuffer'>): number {
  return s.referenceRate + s.rateBuffer;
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

export function chargeableWeight(
  actualKg: number,
  d: Dimensions | null,
  c: Pick<CargoSettings, 'volumetricDivisor' | 'weightRounding' | 'roundingStepKg' | 'minChargeableKg'>,
): ChargeableWeight {
  const volumetricKg = d ? volumetricWeight(d, c.volumetricDivisor) : 0;
  let kg = Math.max(actualKg, volumetricKg);
  if (c.weightRounding === 'ceil') {
    const step = c.roundingStepKg > 0 ? c.roundingStepKg : 1;
    // small epsilon avoids 2.0000000001 rounding up to 3
    kg = Math.ceil(kg / step - 1e-9) * step;
  }
  kg = Math.max(kg, c.minChargeableKg);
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
export function describeWeightRule(c: Pick<CargoSettings, 'weightRounding' | 'roundingStepKg' | 'minChargeableKg'>): string {
  const parts: string[] = [];
  if (c.weightRounding === 'ceil') parts.push(`dibulatkan ke atas per ${kgText(c.roundingStepKg > 0 ? c.roundingStepKg : 1)}`);
  if (c.minChargeableKg > 0) parts.push(`minimum ${kgText(c.minChargeableKg)} per pesanan`);
  return parts.join(', ');
}
