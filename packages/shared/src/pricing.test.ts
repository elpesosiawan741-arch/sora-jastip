import { describe, expect, it } from 'vitest';
import {
  cargoVariance,
  cargoSettlement,
  chargeableWeight,
  describeWeightRule,
  cargoOptions,
  hematQuotedKg,
  hematRules,
  cargoCustomerCharge,
  cargoInternalCost,
  priceProductLine,
  quotationRate,
  selectTier,
  validatePricingSettings,
  type CargoSettings,
  type PricingSettings,
} from './pricing';

// Test fixture mirroring the initial configuration from the master prompt.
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
  tierBasis: 'line',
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

describe('quotationRate', () => {
  it('adds buffer to reference rate', () => {
    expect(quotationRate(pricing)).toBe(112);
  });
});

describe('selectTier', () => {
  it('picks the highest tier whose minimum is met', () => {
    expect(selectTier(499_999, pricing.tiers)?.markupPercent).toBe(20);
    expect(selectTier(500_000, pricing.tiers)?.markupPercent).toBe(15);
    expect(selectTier(2_000_000, pricing.tiers)?.markupPercent).toBe(15);
    expect(selectTier(2_000_001, pricing.tiers)?.markupPercent).toBe(10);
  });
  it('works with unsorted tiers', () => {
    expect(selectTier(600_000, [...pricing.tiers].reverse())?.markupPercent).toBe(15);
  });
});

describe('priceProductLine', () => {
  it('applies minimum markup on cheap products', () => {
    // 1000 JPY x 112 = 112,000; 20% = 22,400 < 50,000
    const r = priceProductLine({ priceJpy: 1000, quantity: 1 }, pricing);
    expect(r.productIdr).toBe(112_000);
    expect(r.markupIdr).toBe(50_000);
    expect(r.minMarkupApplied).toBe(true);
    expect(r.totalIdr).toBe(162_000);
  });

  it('uses the middle tier', () => {
    // 10,000 JPY x 112 = 1,120,000; 15% = 168,000
    const r = priceProductLine({ priceJpy: 10_000, quantity: 1 }, pricing);
    expect(r.markupPercent).toBe(15);
    expect(r.markupIdr).toBe(168_000);
    expect(r.totalIdr).toBe(1_288_000);
  });

  it('uses the top tier', () => {
    // 30,000 JPY x 112 = 3,360,000; 10% = 336,000
    const r = priceProductLine({ priceJpy: 30_000, quantity: 1 }, pricing);
    expect(r.markupPercent).toBe(10);
    expect(r.markupIdr).toBe(336_000);
  });

  it('line basis: tier and minimum apply to price x qty', () => {
    // 3000 JPY x 2 x 112 = 672,000 -> 15% = 100,800
    const r = priceProductLine({ priceJpy: 3000, quantity: 2 }, pricing);
    expect(r.productIdr).toBe(672_000);
    expect(r.markupIdr).toBe(100_800);
  });

  it('unit basis: tier and minimum apply per unit', () => {
    // per unit 336,000 -> 20% = 67,200 -> x2 = 134,400
    const r = priceProductLine({ priceJpy: 3000, quantity: 2 }, { ...pricing, tierBasis: 'unit' });
    expect(r.markupIdr).toBe(134_400);
  });

  it('category rule overrides tiers and minimum', () => {
    const s: PricingSettings = {
      ...pricing,
      categoryRules: [{ id: 'r1', category: 'electronics', label: 'Elektronik', markupPercent: 8, minMarkupIdr: 30_000 }],
    };
    const r = priceProductLine({ priceJpy: 10_000, quantity: 1, category: 'electronics' }, s);
    expect(r.source).toBe('category');
    expect(r.markupPercent).toBe(8);
    expect(r.markupIdr).toBe(89_600);
  });

  it('changing settings changes results (nothing hardcoded)', () => {
    const r = priceProductLine(
      { priceJpy: 10_000, quantity: 1 },
      { ...pricing, referenceRate: 100, rateBuffer: 0, tiers: [{ minIdr: 0, markupPercent: 50 }], minMarkupIdr: 0 },
    );
    expect(r.productIdr).toBe(1_000_000);
    expect(r.markupIdr).toBe(500_000);
  });

  it('rounds the total up and attributes the difference to markup', () => {
    const r = priceProductLine({ priceJpy: 10_001, quantity: 1 }, { ...pricing, roundingIdr: 1000 });
    expect(r.totalIdr % 1000).toBe(0);
    expect(r.productIdr + r.markupIdr).toBe(r.totalIdr);
  });

  it('rejects invalid input', () => {
    expect(() => priceProductLine({ priceJpy: -1, quantity: 1 }, pricing)).toThrow();
    expect(() => priceProductLine({ priceJpy: 1, quantity: 0 }, pricing)).toThrow();
  });
});

describe('chargeableWeight', () => {
  it('uses the higher of actual and volumetric weight, rounded up', () => {
    // 40x30x20 / 5000 = 4.8 kg volumetric vs 3.2 actual -> 5
    const w = chargeableWeight(3.2, { lengthCm: 40, widthCm: 30, heightCm: 20 }, cargo);
    expect(w.volumetricKg).toBe(4.8);
    expect(w.chargeableKg).toBe(5);
  });
  it('actual weight wins when heavier', () => {
    expect(chargeableWeight(7.1, { lengthCm: 10, widthCm: 10, heightCm: 10 }, cargo).chargeableKg).toBe(8);
  });
  it('does not round an exact kilogram up', () => {
    expect(chargeableWeight(2, null, cargo).chargeableKg).toBe(2);
  });
  it('respects minimum chargeable weight and half-kg steps', () => {
    expect(chargeableWeight(0.3, null, { ...cargo, minChargeableKg: 1 }).chargeableKg).toBe(1);
    expect(chargeableWeight(1.2, null, { ...cargo, roundingStepKg: 0.5 }).chargeableKg).toBe(1.5);
    expect(chargeableWeight(1.2, null, { ...cargo, weightRounding: 'none' }).chargeableKg).toBe(1.2);
  });
});

describe('cargo charges', () => {
  it('customer and internal amounts come from settings', () => {
    expect(cargoCustomerCharge(5, cargo)).toBe(1_475_000);
    expect(cargoInternalCost(5, cargo)).toBe(1_150_000);
  });
});

describe('cargoVariance', () => {
  it('keeps quote when actual is lower', () => {
    expect(cargoVariance(1_000_000, 900_000, cargo).outcome).toBe('within_quote');
  });
  it('absorbs increases within tolerance', () => {
    expect(cargoVariance(1_000_000, 1_050_000, cargo).outcome).toBe('absorbed');
  });
  it('requires approval above tolerance', () => {
    expect(cargoVariance(1_000_000, 1_050_001, cargo).outcome).toBe('needs_customer_approval');
  });
});

describe('validatePricingSettings', () => {
  it('accepts the fixture', () => {
    expect(validatePricingSettings(pricing)).toEqual([]);
  });
  it('requires a tier from zero and unique thresholds', () => {
    expect(validatePricingSettings({ ...pricing, tiers: [{ minIdr: 10, markupPercent: 5 }] })).not.toEqual([]);
    expect(
      validatePricingSettings({ ...pricing, tiers: [{ minIdr: 0, markupPercent: 5 }, { minIdr: 0, markupPercent: 6 }] }),
    ).not.toEqual([]);
  });
});

describe('cargoSettlement', () => {
  const c = { varianceTolerancePercent: 5 } as const;
  it('ignores differences within tolerance either way', () => {
    expect(cargoSettlement(1_000_000, 1_050_000, c).outcome).toBe('within_tolerance');
    expect(cargoSettlement(1_000_000, 950_000, c).outcome).toBe('within_tolerance');
  });
  it('charges the full difference above tolerance', () => {
    expect(cargoSettlement(1_000_000, 1_180_000, c)).toMatchObject({ outcome: 'extra_charge', amountIdr: 180_000 });
  });
  it('keeps the quote when lighter (decision #1) unless the policy credits the difference', () => {
    expect(cargoSettlement(1_180_000, 885_000, c).outcome).toBe('within_tolerance');
    expect(cargoSettlement(1_180_000, 885_000, { ...c, underchargePolicy: 'credit_difference' })).toMatchObject({ outcome: 'credit', amountIdr: 295_000 });
  });
  it('charges everything when nothing was quoted for cargo', () => {
    expect(cargoSettlement(0, 295_000, c)).toMatchObject({ outcome: 'extra_charge', amountIdr: 295_000 });
  });
});

describe('describeWeightRule', () => {
  it('describes step and minimum in Indonesian number format', () => {
    expect(describeWeightRule({ weightRounding: 'ceil', roundingStepKg: 0.1, minChargeableKg: 0.5 })).toBe(
      'dibulatkan ke atas per 0,1 kg, minimum 0,5 kg per pesanan',
    );
  });
  it('omits parts that do not apply', () => {
    expect(describeWeightRule({ weightRounding: 'none', roundingStepKg: 1, minChargeableKg: 0 })).toBe('');
  });
  it('charges 0.2 kg as the 0.5 kg minimum and 1.23 kg as 1.3 kg', () => {
    const c = { volumetricDivisor: 5000, weightRounding: 'ceil' as const, roundingStepKg: 0.1, minChargeableKg: 0.5 };
    expect(chargeableWeight(0.2, null, c).chargeableKg).toBe(0.5);
    expect(chargeableWeight(1.23, null, c).chargeableKg).toBe(1.3);
    expect(chargeableWeight(1.2, null, c).chargeableKg).toBe(1.2);
  });
});

describe('Hemat vs Langsung', () => {
  const c = {
    customerTariffPerKg: 295_000,
    internalCostPerKg: 230_000,
    volumetricDivisor: 5000,
    weightRounding: 'ceil' as const,
    roundingStepKg: 1,
    minChargeableKg: 1,
    varianceTolerancePercent: 5,
    hematEnabled: true,
    hematMinChargeableKg: 0.5,
    hematRoundingStepKg: 0.1,
    hematPackingAllowancePercent: 10,
    hematPackingAllowanceMinKg: 0.1,
    repackFeeIdr: 0,
  };
  const bagBox = { lengthCm: 35, widthCm: 25, heightCm: 15 }; // 2.625 kg volumetric

  it('Hemat ignores the box size; Langsung uses volumetric weight', () => {
    expect(chargeableWeight(0.6, bagBox, c, 'hemat').chargeableKg).toBe(0.6);
    expect(chargeableWeight(0.6, bagBox, c, 'langsung').chargeableKg).toBe(3);
  });
  it('each mode has its own minimum', () => {
    expect(chargeableWeight(0.15, null, c, 'hemat').chargeableKg).toBe(0.5);
    expect(chargeableWeight(0.15, null, c, 'langsung').chargeableKg).toBe(1);
    expect(describeWeightRule(c, 'hemat')).toBe('dibulatkan ke atas per 0,1 kg, minimum 0,5 kg per pesanan');
    expect(describeWeightRule(c)).toBe('dibulatkan ke atas per 1 kg, minimum 1 kg per pesanan');
  });
  it('each mode has its own rounding step', () => {
    expect(chargeableWeight(1.23, null, c, 'hemat').chargeableKg).toBe(1.3);
    expect(chargeableWeight(1.23, null, c, 'langsung').chargeableKg).toBe(2);
    const { hematRoundingStepKg: _s, ...noStep } = c;
    expect(chargeableWeight(1.23, null, noStep, 'hemat').chargeableKg).toBe(1.3);
  });
  it('Hemat quotes add a packing allowance (larger of 10% and 0.1 kg)', () => {
    expect(hematQuotedKg(0.6, c)).toBe(0.7);
    expect(hematQuotedKg(3, c)).toBe(3.3);
  });
  it('prices both options; Hemat off or not allowed gives only Langsung', () => {
    const o = cargoOptions(0.6, bagBox, { ...c, repackFeeIdr: 10_000 });
    expect(o.langsung).toMatchObject({ chargeableKg: 3, cargoIdr: 885_000, totalIdr: 885_000, etaText: 'sekitar 2 minggu' });
    expect(o.hemat).toMatchObject({ basisKg: 0.7, chargeableKg: 0.7, cargoIdr: 206_500, repackFeeIdr: 10_000, totalIdr: 216_500, etaText: '4–6 minggu' });
    expect(cargoOptions(0.6, bagBox, c, false).hemat).toBeNull();
    expect(cargoOptions(0.6, bagBox, { ...c, hematEnabled: false }).hemat).toBeNull();
  });
  it('settings saved before Hemat existed fall back to defaults with Hemat off', () => {
    const { hematEnabled: _a, hematMinChargeableKg: _b, ...old } = c;
    expect(hematRules(old).hematEnabled).toBe(false);
    expect(chargeableWeight(0.2, null, old, 'hemat').chargeableKg).toBe(0.5);
  });
});
