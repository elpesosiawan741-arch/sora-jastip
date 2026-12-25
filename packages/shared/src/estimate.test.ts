import { describe, expect, it } from 'vitest';
import { publicEstimate, publicEstimateSchema } from './estimate';
import type { CargoSettings, PricingSettings } from './pricing';

const pricing: PricingSettings = {
  referenceRate: 110,
  rateBuffer: 2,
  quotationValidityHours: 24,
  tiers: [
    { minIdr: 0, markupPercent: 20 },
    { minIdr: 500_000, markupPercent: 15 },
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
  minChargeableKg: 1,
  varianceTolerancePercent: 5,
  hematEnabled: true,
};

describe('publicEstimate', () => {
  it('itemises product, service fee and cargo for both shipping modes', () => {
    const e = publicEstimate({ priceJpy: 4200, weightKg: 0.4 }, pricing, cargo);
    expect(e).toMatchObject({ rate: 112, productIdr: 470_400, serviceIdr: 94_080 });
    expect(e.hemat).toMatchObject({ chargeableKg: 0.5, cargoIdr: 147_500, totalIdr: 711_980 });
    expect(e.langsung).toMatchObject({ chargeableKg: 1, cargoIdr: 295_000, totalIdr: 859_480 });
  });

  it('uses the box size for Langsung only, and only when all three sides are given', () => {
    const box = { lengthCm: 40, widthCm: 30, heightCm: 20 };
    const full = publicEstimate({ priceJpy: 4200, weightKg: 0.4, ...box }, pricing, cargo);
    expect(full.langsung.chargeableKg).toBe(5);
    expect(full.hemat?.chargeableKg).toBe(0.5);
    expect(publicEstimate({ priceJpy: 4200, weightKg: 0.4, ...box, heightCm: null }, pricing, cargo).langsung.chargeableKg).toBe(1);
  });

  it('leaves Hemat out when it is off, and adds the repack fee when there is one', () => {
    expect(publicEstimate({ priceJpy: 4200, weightKg: 0.4 }, pricing, { ...cargo, hematEnabled: false }).hemat).toBeNull();
    expect(publicEstimate({ priceJpy: 4200, weightKg: 0.4 }, pricing, { ...cargo, repackFeeIdr: 10_000 }).hemat?.totalIdr).toBe(721_980);
  });

  it('never exposes markup percent or internal cost', () => {
    expect(JSON.stringify(publicEstimate({ priceJpy: 4200, weightKg: 0.4 }, pricing, cargo))).not.toMatch(/markup|percent|internal|230000/i);
  });

  it('rejects empty, zero and oversized input', () => {
    for (const bad of [{}, { priceJpy: 0, weightKg: 1 }, { priceJpy: 100, weightKg: 0 }, { priceJpy: 100, weightKg: 101 }, { priceJpy: 100, weightKg: 1, lengthCm: 301 }]) {
      expect(publicEstimateSchema.safeParse(bad).success).toBe(false);
    }
  });
});
