/**
 * "Prediksi vs Berat Asli": how far the weight used in the quotation (AI, manual or store catalog)
 * was from the weight measured at the cargo weigh step, and what that did to the cargo margin.
 * Pure functions so the API and tests share one calculation.
 */

/** Where the quoted weight came from. */
export type WeightEstimateSource = 'ai' | 'ai_edited' | 'manual' | 'store_catalog' | 'unknown';

export const WEIGHT_SOURCE_LABELS: Record<WeightEstimateSource, string> = {
  ai: 'AI',
  ai_edited: 'AI (dikoreksi admin)',
  manual: 'Manual',
  store_catalog: 'Katalog toko',
  unknown: 'Tidak tercatat',
};

/** under = lighter than quoted; ok = within +tolerance; over_tolerance = customer pays extra; over_break_even = cargo at a loss before any extra charge. */
export type WeightAccuracyFlag = 'under' | 'ok' | 'over_tolerance' | 'over_break_even';

export const WEIGHT_FLAG_LABELS: Record<WeightAccuracyFlag, string> = {
  under: 'Lebih ringan',
  ok: 'Sesuai (≤ toleransi)',
  over_tolerance: 'Lebih berat > toleransi',
  over_break_even: 'Lebih berat > titik impas',
};

export interface WeightAccuracyInput {
  quoted: { estimatedWeightKg: number; volumetricKg: number; chargeableKg: number; amountIdr: number };
  actual: { weightKg: number; volumetricKg: number; chargeableKg: number; amountIdr: number };
  /** Raw AI prediction for the package (before admin edits), if the quote used AI. */
  aiPredictedKg: number | null;
  internalCostPerKg: number;
  customerTariffPerKg: number;
  tolerancePercent: number;
  /** Extra cargo charge billed to the customer that still stands (not rejected/waived). */
  extraChargeIdr: number;
  /** Cargo difference credited back to the customer. */
  creditIdr: number;
}

export interface WeightAccuracyResult {
  differenceKg: number;
  /** Chargeable weight difference vs the quote, in % of the quoted chargeable weight. */
  differencePercent: number | null;
  /** Same, on the unrounded billable weight max(actual, volumetric): how far the estimate itself was off. */
  rawDifferencePercent: number | null;
  flag: WeightAccuracyFlag;
  /** Cargo margin the quote planned for: quoted charge − partner cost at quoted weight. */
  plannedMarginIdr: number;
  /** Partner cost at the weighed weight. */
  actualCostIdr: number;
  /** Cargo money kept: quoted charge + extra charge − credit − partner cost at weighed weight. */
  actualMarginIdr: number;
  /** actual − planned. Negative = the estimate cost margin. */
  marginImpactIdr: number;
  /** Margin if no extra charge had been billed (shows what the 5% rule protected). */
  marginWithoutExtraIdr: number;
}

/** % above the quoted weight at which the cargo tariff no longer covers the partner cost. */
export function breakEvenPercent(customerTariffPerKg: number, internalCostPerKg: number): number | null {
  if (internalCostPerKg <= 0) return null;
  return round1((customerTariffPerKg / internalCostPerKg - 1) * 100);
}

export function weightAccuracy(i: WeightAccuracyInput): WeightAccuracyResult {
  const differenceKg = round3(i.actual.chargeableKg - i.quoted.chargeableKg);
  const differencePercent = i.quoted.chargeableKg > 0 ? round1((differenceKg / i.quoted.chargeableKg) * 100) : null;
  const rawQuoted = Math.max(i.quoted.estimatedWeightKg, i.quoted.volumetricKg);
  const rawActual = Math.max(i.actual.weightKg, i.actual.volumetricKg);
  const rawDifferencePercent = rawQuoted > 0 ? round1(((rawActual - rawQuoted) / rawQuoted) * 100) : null;
  const be = breakEvenPercent(i.customerTariffPerKg, i.internalCostPerKg);
  let flag: WeightAccuracyFlag = 'ok';
  if (differenceKg < 0) flag = 'under';
  else if (differencePercent != null && be != null && differencePercent > be) flag = 'over_break_even';
  else if (differencePercent != null && differencePercent > i.tolerancePercent) flag = 'over_tolerance';
  else if (differencePercent == null && differenceKg > 0) flag = 'over_tolerance';

  const plannedCost = Math.ceil(i.quoted.chargeableKg * i.internalCostPerKg);
  const actualCostIdr = Math.ceil(i.actual.chargeableKg * i.internalCostPerKg);
  const plannedMarginIdr = i.quoted.amountIdr - plannedCost;
  const marginWithoutExtraIdr = i.quoted.amountIdr - i.creditIdr - actualCostIdr;
  const actualMarginIdr = marginWithoutExtraIdr + i.extraChargeIdr;
  return {
    differenceKg,
    differencePercent,
    rawDifferencePercent,
    flag,
    plannedMarginIdr,
    actualCostIdr,
    actualMarginIdr,
    marginImpactIdr: actualMarginIdr - plannedMarginIdr,
    marginWithoutExtraIdr,
  };
}

export interface WeightAccuracySummary {
  orders: number;
  /** Mean of |difference %| (how far off, either way). */
  avgAbsErrorPercent: number | null;
  /** Mean of |raw difference %| before weight rounding (accuracy of the estimate itself). */
  avgAbsRawErrorPercent: number | null;
  /** Mean of signed difference % (positive = estimates tend to be too light). */
  avgErrorPercent: number | null;
  under: number;
  ok: number;
  overTolerance: number;
  overBreakEven: number;
  /** Share of orders weighed above the tolerance (over_tolerance + over_break_even), %. */
  overTolerancePercent: number | null;
  plannedMarginIdr: number;
  actualMarginIdr: number;
  marginImpactIdr: number;
  extraChargeIdr: number;
  /** Orders where cargo lost money even after extra charges. */
  lossOrders: number;
}

export function summarizeWeightAccuracy(rows: Pick<WeightAccuracyResult & WeightAccuracyInput, 'differencePercent' | 'rawDifferencePercent' | 'flag' | 'plannedMarginIdr' | 'actualMarginIdr' | 'marginImpactIdr' | 'extraChargeIdr'>[]): WeightAccuracySummary {
  const pcts = rows.map((r) => r.differencePercent).filter((p): p is number => p != null);
  const raw = rows.map((r) => r.rawDifferencePercent).filter((p): p is number => p != null);
  const count = (f: WeightAccuracyFlag) => rows.filter((r) => r.flag === f).length;
  const sum = (k: 'plannedMarginIdr' | 'actualMarginIdr' | 'marginImpactIdr' | 'extraChargeIdr') => rows.reduce((s, r) => s + r[k], 0);
  const overTolerance = count('over_tolerance');
  const overBreakEven = count('over_break_even');
  return {
    orders: rows.length,
    avgAbsErrorPercent: pcts.length ? round1(pcts.reduce((s, p) => s + Math.abs(p), 0) / pcts.length) : null,
    avgAbsRawErrorPercent: raw.length ? round1(raw.reduce((s, p) => s + Math.abs(p), 0) / raw.length) : null,
    avgErrorPercent: pcts.length ? round1(pcts.reduce((s, p) => s + p, 0) / pcts.length) : null,
    under: count('under'),
    ok: count('ok'),
    overTolerance,
    overBreakEven,
    overTolerancePercent: rows.length ? round1(((overTolerance + overBreakEven) / rows.length) * 100) : null,
    plannedMarginIdr: sum('plannedMarginIdr'),
    actualMarginIdr: sum('actualMarginIdr'),
    marginImpactIdr: sum('marginImpactIdr'),
    extraChargeIdr: sum('extraChargeIdr'),
    lossOrders: rows.filter((r) => r.actualMarginIdr < 0).length,
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
