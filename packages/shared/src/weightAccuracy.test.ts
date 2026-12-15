import { describe, expect, it } from 'vitest';
import { breakEvenPercent, summarizeWeightAccuracy, weightAccuracy, type WeightAccuracyInput } from './weightAccuracy';

const base = (quotedKg: number, actualKg: number, over: Partial<WeightAccuracyInput> = {}): WeightAccuracyInput => ({
  quoted: { estimatedWeightKg: quotedKg, volumetricKg: 0, chargeableKg: quotedKg, amountIdr: quotedKg * 295_000 },
  actual: { weightKg: actualKg, volumetricKg: 0, chargeableKg: actualKg, amountIdr: actualKg * 295_000 },
  aiPredictedKg: quotedKg,
  internalCostPerKg: 230_000,
  customerTariffPerKg: 295_000,
  tolerancePercent: 5,
  extraChargeIdr: 0,
  creditIdr: 0,
  ...over,
});

describe('weightAccuracy', () => {
  it('break-even for Rp295k vs Rp230k is about 28%', () => {
    expect(breakEvenPercent(295_000, 230_000)).toBe(28.3);
    expect(breakEvenPercent(295_000, 0)).toBeNull();
  });

  it('exact estimate keeps the planned margin', () => {
    const r = weightAccuracy(base(2, 2));
    expect(r.flag).toBe('ok');
    expect(r.differencePercent).toBe(0);
    expect(r.plannedMarginIdr).toBe(130_000);
    expect(r.marginImpactIdr).toBe(0);
  });

  it('lighter than quoted (keep quote) raises the margin', () => {
    const r = weightAccuracy(base(3, 2));
    expect(r.flag).toBe('under');
    expect(r.differenceKg).toBe(-1);
    expect(r.marginImpactIdr).toBe(230_000);
  });

  it('flags over tolerance and counts the extra charge', () => {
    const r = weightAccuracy(base(10, 12, { extraChargeIdr: 590_000 }));
    expect(r.differencePercent).toBe(20);
    expect(r.flag).toBe('over_tolerance');
    expect(r.marginWithoutExtraIdr).toBe(2_950_000 - 2_760_000);
    expect(r.actualMarginIdr).toBe(2_950_000 + 590_000 - 2_760_000);
  });

  it('flags over break-even', () => {
    const r = weightAccuracy(base(2, 3));
    expect(r.differencePercent).toBe(50);
    expect(r.flag).toBe('over_break_even');
    expect(r.actualMarginIdr).toBeLessThan(0);
  });

  it('summarizes', () => {
    const rows = [base(2, 2), base(3, 2), base(2, 3)].map((i) => ({ ...i, ...weightAccuracy(i) }));
    const s = summarizeWeightAccuracy(rows);
    expect(s.orders).toBe(3);
    expect(s.under).toBe(1);
    expect(s.overBreakEven).toBe(1);
    expect(s.overTolerancePercent).toBe(33.3);
    expect(s.avgErrorPercent).toBe(5.6); // (0 − 33.3 + 50) / 3
    expect(s.avgAbsErrorPercent).toBe(27.8);
    expect(s.lossOrders).toBe(1);
    expect(s.avgAbsRawErrorPercent).toBe(27.8);
  });

  it('raw error shows misses hidden by rounding up to whole kg', () => {
    const i = base(2, 2);
    i.quoted.estimatedWeightKg = 1.6;
    i.actual.weightKg = 1.8;
    const r = weightAccuracy(i);
    expect(r.differencePercent).toBe(0);
    expect(r.rawDifferencePercent).toBe(12.5);
  });
});
