import { describe, expect, it } from 'vitest';
import { hasProductSpecs, parseProductSpecs } from './productSpecs';

describe('parseProductSpecs', () => {
  it('reads Amazon "Product Details" (English): package size and its weight', () => {
    const text = [
      'Batteries ‏ : ‎ 1 Lithium Metal batteries required. (included)',
      'Package Dimensions ‏ : ‎ 14.71 x 5.51 x 2.39 cm; 21 g',
      'Release date ‏ : ‎ August 27, 2021',
      'Item model number ‏ : ‎ F-91WS-2JH',
    ].join('\n');
    expect(parseProductSpecs(text)).toEqual({
      packageSizeCm: { lengthCm: 14.7, widthCm: 5.5, heightCm: 2.4 },
      packageWeightKg: 0.021,
      itemSizeCm: null,
      itemWeightKg: null,
    });
  });

  it('reads Amazon 登録情報 (Japanese) and spec tables with tabs', () => {
    const s = parseProductSpecs('梱包サイズ ‏ : ‎ 45 x 40 x 15 cm; 4.5 kg\n商品の重量\t3.2 kg\n商品の寸法\t39 x 35 x 9 cm');
    expect(s.packageSizeCm).toEqual({ lengthCm: 45, widthCm: 40, heightCm: 15 });
    expect(s.packageWeightKg).toBe(4.5);
    expect(s.itemWeightKg).toBe(3.2);
    expect(s.itemSizeCm).toEqual({ lengthCm: 39, widthCm: 35, heightCm: 9 });
  });

  it('reads Rakuten-style free text on one line, full-width characters and mm', () => {
    const s = parseProductSpecs('素材：綿100% サイズ：約Ｗ３００×Ｄ２００×Ｈ１００mm 重量：約1,200g 原産国：日本');
    expect(s.itemSizeCm).toEqual({ lengthCm: 30, widthCm: 20, heightCm: 10 });
    expect(s.itemWeightKg).toBe(1.2);
    expect(s.packageSizeCm).toBeNull();
  });

  it('reads Yodobashi spec rows: one row per side, as item-only figures', () => {
    const rows = ['ディスプレイ : 14インチ', '読取可能範囲 : 302×189mm', '重量 : 0.699kg', '幅 : 323mm', '高さ : 5.9mm', '奥行き : 210mm'];
    const expected = { packageSizeCm: null, packageWeightKg: null, itemSizeCm: { lengthCm: 32.3, widthCm: 21, heightCm: 0.6 }, itemWeightKg: 0.699 };
    expect(parseProductSpecs(rows.join('\n'))).toEqual(expected);
    expect(parseProductSpecs('その他(外形・質量) : ●外形寸法（W×D×H）：323×210×5.9mm ●質量：699g')).toEqual(expected);
    // a missing side is not a size
    expect(parseProductSpecs('幅 : 323mm\n高さ : 5.9mm').itemSizeCm).toBeNull();
  });

  it('package weight label wins over the plain weight label', () => {
    const s = parseProductSpecs('梱包重量：850g\n本体重量：600g');
    expect(s.packageWeightKg).toBe(0.85);
    expect(s.itemWeightKg).toBe(0.6);
  });

  it('converts inches and pounds/ounces', () => {
    const s = parseProductSpecs('Package Dimensions : 10 x 5 x 2 inches; 8 ounces\nItem Weight : 1.5 pounds');
    expect(s.packageSizeCm).toEqual({ lengthCm: 25.4, widthCm: 12.7, heightCm: 5.1 });
    expect(s.packageWeightKg).toBeCloseTo(0.2268, 3);
    expect(s.itemWeightKg).toBeCloseTo(0.6804, 3);
  });

  it('ignores sizes without a unit, clothing sizes and unrelated text', () => {
    expect(hasProductSpecs(parseProductSpecs('サイズ：147×55×24'))).toBe(false);
    expect(hasProductSpecs(parseProductSpecs('サイズ：S / M / L\nサイズ感：普通\nSize chart below'))).toBe(false);
    expect(hasProductSpecs(parseProductSpecs('', null, undefined, '綿100%'))).toBe(false);
  });

  it('takes the first value found, earlier texts first', () => {
    const s = parseProductSpecs('Item Weight : 21 g', 'Item Weight : 500 g');
    expect(s.itemWeightKg).toBe(0.021);
  });
});
