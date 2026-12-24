import { describe, expect, it } from 'vitest';
import type { CargoSettings, PricingSettings } from './pricing';
import { checkImportUrl, importHostAllowed, productSlug, productUpdateSchema, storeBillableKg, storeQuote, storeUnitPrice } from './store';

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
  minChargeableKg: 1,
  varianceTolerancePercent: 5,
};

describe('storeUnitPrice', () => {
  it('adds item, markup, domestic shipping and cargo for the unit weight', () => {
    // ¥1.000 × 112 = 112.000; 20% = 22.400 < minimum 50.000 → 162.000; cargo 0,3 kg × 295.000 = 88.500
    expect(storeUnitPrice({ priceJpy: 1000, weightKg: 0.3, domesticShippingJpy: 0 }, pricing, cargo)).toBe(250_500);
    // + ¥500 domestic shipping × 112 = 56.000
    expect(storeUnitPrice({ priceJpy: 1000, weightKg: 0.3, domesticShippingJpy: 500 }, pricing, cargo)).toBe(306_500);
  });

  it('rounds up like quotations', () => {
    expect(storeUnitPrice({ priceJpy: 1000, weightKg: 0.3, domesticShippingJpy: 0 }, { ...pricing, roundingIdr: 1000 }, cargo)).toBe(251_000);
  });
});

describe('storeQuote', () => {
  const line = { productId: 'p1abcdef', variantId: 'v1', name: 'Snack', priceJpy: 1000, weightKg: 0.3, domesticShippingJpy: 0 };

  it('charges at least the minimum kg per order and shows the difference as its own amount', () => {
    const r = storeQuote([{ ...line, quantity: 1 }], pricing, cargo, 'full_upfront');
    expect(r.quote.cargo?.chargeableKg).toBe(1);
    expect(r.quote.totals.totalIdr).toBe(162_000 + 295_000);
    expect(r.listedTotalIdr).toBe(250_500);
    expect(r.cargoAdjustmentIdr).toBe(206_500);
  });

  it('needs no adjustment when the weight lands on a whole kg', () => {
    const r = storeQuote([{ ...line, weightKg: 0.5, quantity: 2 }], pricing, cargo, 'full_upfront');
    expect(r.totalWeightKg).toBe(1);
    expect(r.cargoAdjustmentIdr).toBe(0);
    expect(r.quote.totals.totalIdr).toBe(r.listedTotalIdr);
  });

  it('bulky light items are charged on volumetric weight, like regular orders', () => {
    const box = { ...line, lengthCm: 40, widthCm: 30, heightCm: 20 }; // 24000 cm3 / divisor
    const vol = (40 * 30 * 20) / cargo.volumetricDivisor;
    expect(storeBillableKg(box, cargo)).toBeCloseTo(Math.max(0.3, vol), 3);
    expect(storeUnitPrice(box, pricing, cargo)).toBeGreaterThan(storeUnitPrice(line, pricing, cargo));
    const r = storeQuote([{ ...box, quantity: 1 }], pricing, cargo, 'full_upfront');
    expect(r.totalWeightKg).toBeCloseTo(Math.max(0.3, vol), 3);
  });

  it('size is ignored until all three sides are filled in', () => {
    expect(storeBillableKg({ ...line, lengthCm: 40, widthCm: 30, heightCm: null }, cargo)).toBe(0.3);
    expect(storeUnitPrice({ ...line, lengthCm: 40, widthCm: 30, heightCm: 0 }, pricing, cargo)).toBe(storeUnitPrice(line, pricing, cargo));
  });

  it('puts domestic shipping on its own quotation line', () => {
    const r = storeQuote([{ ...line, domesticShippingJpy: 300, quantity: 2 }], pricing, cargo, 'full_upfront');
    expect(r.quote.extras).toEqual([{ label: 'Ongkir domestik Jepang', amountJpy: 600, amountIdr: 67_200 }]);
  });
});

describe('import URL allowlist', () => {
  it('accepts known marketplaces and their subdomains', () => {
    expect(importHostAllowed('item.rakuten.co.jp')).toBe(true);
    expect(importHostAllowed('www.amazon.co.jp')).toBe(true);
    expect(importHostAllowed('jp.mercari.com')).toBe(true);
    expect(importHostAllowed('www.yodobashi.com')).toBe(true);
    expect(checkImportUrl('http://item.rakuten.co.jp/shop/item/')).toEqual({ ok: true, url: 'https://item.rakuten.co.jp/shop/item/' });
  });

  it('refuses other hosts, look-alikes, ports and credentials', () => {
    expect(importHostAllowed('evil-rakuten.co.jp')).toBe(false);
    expect(importHostAllowed('rakuten.co.jp.evil.com')).toBe(false);
    expect(checkImportUrl('http://169.254.169.254/latest').ok).toBe(false);
    expect(checkImportUrl('https://item.rakuten.co.jp:8080/x').ok).toBe(false);
    expect(checkImportUrl('https://a:b@item.rakuten.co.jp/x').ok).toBe(false);
    expect(checkImportUrl('file:///etc/passwd').ok).toBe(false);
  });
});

describe('product schema and slug', () => {
  it('rejects duplicate variant ids and negative prices', () => {
    const v = { id: 'a', label: 'Standar', priceJpy: 100, weightKg: 0.1 };
    expect(productUpdateSchema.safeParse({ variants: [v, v] }).success).toBe(false);
    expect(productUpdateSchema.safeParse({ variants: [{ ...v, priceJpy: -1 }] }).success).toBe(false);
    expect(productUpdateSchema.parse({ variants: [v] }).variants?.[0]?.stock).toBeNull();
  });

  it('a partial update keeps only the fields sent', () => {
    expect(Object.keys(productUpdateSchema.parse({ name: 'Tokyo Banana' }))).toEqual(['name']);
  });

  it('makes readable slugs', () => {
    expect(productSlug('Tokyo Banana 8 pcs (Original)', 'AbCdEf123')).toBe('tokyo-banana-8-pcs-original-abcdef');
    expect(productSlug('東京ばな奈', 'xyz789abc')).toBe('produk-xyz789');
  });
});
