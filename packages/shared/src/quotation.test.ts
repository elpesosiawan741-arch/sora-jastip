import { describe, expect, it } from 'vitest';
import { buildQuotation, describeCargoWeight, type QuoteInput } from './quotation';
import type { CargoSettings, PricingSettings } from './pricing';
import { quotationInputSchema } from './schemas';

const pricing: PricingSettings = {
  referenceRate: 110,
  rateBuffer: 2,
  quotationValidityHours: 24,
  tiers: [
    { minIdr: 0, markupPercent: 20 },
    { minIdr: 500_000, markupPercent: 15 },
    { minIdr: 2_000_001, markupPercent: 10 },
  ],
  minMarkupIdr: 50_000,
  tierBasis: 'unit',
  categoryRules: [],
  roundingIdr: 1,
};

const cargo: CargoSettings = {
  customerTariffPerKg: 295_000,
  internalCostPerKg: 230_000,
  volumetricDivisor: 5000,
  weightRounding: 'ceil',
  roundingStepKg: 1,
  minChargeableKg: 0,
  varianceTolerancePercent: 5,
};

const base: QuoteInput = {
  items: [
    { itemId: 'a', position: 0, name: 'Tas', quantity: 2, priceJpy: 3000 },
    { itemId: 'b', position: 1, name: 'Kaos', quantity: 1, priceJpy: 1000 },
  ],
  extras: [{ label: 'Ongkir domestik Jepang', amountJpy: 800 }],
  cargo: { estimatedWeightKg: 1.4, dimensions: { lengthCm: 30, widthCm: 20, heightCm: 10 } },
  serviceChargeIdr: 0,
  serviceChargeLabel: '',
  adjustment: null,
};

describe('buildQuotation', () => {
  it('prices every component from settings (per-unit markup)', () => {
    const q = buildQuotation(base, pricing, cargo, 'full_upfront');
    // Tas: 3000*112 = 336,000/unit -> 20% = 67,200 >= 50,000 -> x2 = 134,400
    expect(q.lines[0]!.productIdr).toBe(672_000);
    expect(q.lines[0]!.markupIdr).toBe(134_400);
    // Kaos: 112,000 -> 20% = 22,400 -> min 50,000
    expect(q.lines[1]!.markupIdr).toBe(50_000);
    // Extras at quote rate, no markup
    expect(q.extras[0]!.amountIdr).toBe(89_600);
    // Cargo: max(1.4, 30*20*10/5000=1.2) -> ceil 2 kg x 295,000
    expect(q.cargo!.chargeableKg).toBe(2);
    expect(q.cargo!.amountIdr).toBe(590_000);
    expect(q.totals.totalIdr).toBe(672_000 + 134_400 + 112_000 + 50_000 + 89_600 + 590_000);
    expect(q.totals.dueNowIdr).toBe(q.totals.totalIdr);
    expect(q.internal.cargoInternalCostIdr).toBe(460_000);
    expect(q.internal.cargoMarginIdr).toBe(130_000);
  });

  it('two-stage policy defers the cargo amount', () => {
    const q = buildQuotation(base, pricing, cargo, 'two_stage');
    expect(q.totals.dueLaterIdr).toBe(590_000);
    expect(q.totals.dueNowIdr).toBe(q.totals.totalIdr - 590_000);
  });

  it('includes service charge and signed adjustment', () => {
    const q = buildQuotation(
      { ...base, serviceChargeIdr: 25_000, serviceChargeLabel: 'Packing ekstra', adjustment: { amountIdr: -10_000, reason: 'Diskon pelanggan lama' } },
      pricing,
      cargo,
      'full_upfront',
    );
    expect(q.serviceCharge).toEqual({ label: 'Packing ekstra', amountIdr: 25_000 });
    expect(q.totals.adjustmentIdr).toBe(-10_000);
    const noAdj = buildQuotation(base, pricing, cargo, 'full_upfront');
    expect(q.totals.totalIdr).toBe(noAdj.totals.totalIdr + 15_000);
  });

  it('works without cargo and skips zero extras', () => {
    const q = buildQuotation({ ...base, cargo: null, extras: [{ label: 'x', amountJpy: 0 }] }, pricing, cargo, 'full_upfront');
    expect(q.cargo).toBeNull();
    expect(q.extras).toEqual([]);
  });

  it('rejects empty or non-positive quotations', () => {
    expect(() => buildQuotation({ ...base, items: [] }, pricing, cargo, 'full_upfront')).toThrow();
    expect(() =>
      buildQuotation({ ...base, adjustment: { amountIdr: -100_000_000, reason: 'salah' } }, pricing, cargo, 'full_upfront'),
    ).toThrow();
  });
});

describe('quotationInputSchema', () => {
  it('requires a reason for adjustments', () => {
    expect(quotationInputSchema.safeParse({ adjustment: { amountIdr: 1000, reason: '' } }).success).toBe(false);
    expect(quotationInputSchema.parse({}).extras).toEqual([]);
  });
});

describe('describeCargoWeight', () => {
  it('explains volume weight when it decides the charge', () => {
    const t = describeCargoWeight(
      { estimatedWeightKg: 1.75, dimensions: { lengthCm: 45, widthCm: 32, heightCm: 12 }, volumetricKg: 3.456, chargeableKg: 4 },
      'Rp 295.000/kg',
    );
    expect(t.summary).toBe('Berat asli 1,75 kg · berat volume 3,46 kg (kardus 45 × 32 × 12 cm) → ditagih 4 kg × Rp 295.000/kg');
    expect(t.note).toMatch(/berat volume/);
  });
  it('uses plain wording when actual weight decides', () => {
    const t = describeCargoWeight({ estimatedWeightKg: 2.1, dimensions: null, volumetricKg: 0, chargeableKg: 3 });
    expect(t.summary).toBe('Estimasi berat 2,1 kg → ditagih 3 kg (dibulatkan ke atas)');
    expect(t.note).toBeNull();
  });
});
