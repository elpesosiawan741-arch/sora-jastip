/**
 * Reads shipping weight and size from a store's product details text, before any AI guess.
 * Amazon "Product Details" / 登録情報 ("Package Dimensions : 14.71 x 5.51 x 2.39 cm; 21 g", "梱包サイズ", "商品の重量"),
 * Rakuten/Yahoo spec tables ("サイズ：約W30×D20×H10cm", "重量：約500g"), Yodobashi's one row per side ("幅 : 323mm",
 * "高さ : 5.9mm", "奥行き : 210mm") and similar.
 *
 * Package figures (梱包, Package Dimensions) are what cargo weighs; item figures (本体, Item Weight) lack the packaging,
 * so callers treat them as a lower bound. Values without a unit are ignored (147×55×24 could be mm or cm).
 */

export interface SizeCm {
  lengthCm: number;
  widthCm: number;
  heightCm: number;
}

export interface ProductSpecs {
  packageSizeCm: SizeCm | null;
  packageWeightKg: number | null;
  itemSizeCm: SizeCm | null;
  itemWeightKg: number | null;
}

type Kind = 'pkgDims' | 'pkgWeight' | 'itemDims' | 'itemWeight';

// longer labels first, so "梱包重量" is not read as "重量"
const LABELS: [Kind, string][] = [
  ['pkgDims', 'package dimensions|package size|梱包サイズ|梱包寸法|梱包時サイズ|パッケージサイズ|パッケージ寸法|外箱サイズ|化粧箱サイズ'],
  ['pkgWeight', 'package weight|shipping weight|梱包重量|梱包時重量|梱包時の重量|パッケージ重量|発送重量|配送重量'],
  ['itemDims', 'product dimensions|item dimensions(?: l x w x h)?|商品の寸法|商品寸法|商品サイズ|製品サイズ|製品寸法|本体サイズ|本体寸法|外形寸法|寸法|サイズ|dimensions|size'],
  ['itemWeight', 'item weight|product weight|商品の重量|商品重量|本体重量|本体重さ|製品重量|重量|重さ|質量|weight'],
];
const LABEL_RE = new RegExp(LABELS.map(([k, p]) => `(?<${k}>${p})`).join('|'), 'gi');

const NUM = String.raw`(\d+(?:\.\d+)?)`;
const LEN_UNIT = String.raw`(mm|cm|ｃｍ|センチ|inches|inch|in|インチ|m)(?![a-z])`;
const PREFIX = String.raw`(?:[a-z幅奥行き高さ深長横縦径厚約]{0,4}\s*[:=]?\s*)?`;
const SEP = String.raw`\s*(?:x|×|✕|\*)\s*`;
const DIMS_RE = new RegExp(
  `${PREFIX}${NUM}(?:\\s*${LEN_UNIT})?${SEP}${PREFIX}${NUM}(?:\\s*${LEN_UNIT})?${SEP}${PREFIX}${NUM}(?:\\s*${LEN_UNIT})?`,
  'i',
);
const WEIGHT_RE = new RegExp(`${NUM}\\s*(kilograms|kg|キログラム|キロ|grams|g|グラム|pounds|lbs|lb|ounces|oz)(?![a-z])`, 'i');

/** A spec row holding one side of the item; the three sides together make its size. */
const SIDE_RE = new RegExp(`^\\s*(?:本体)?(?:(?<lengthCm>幅)|(?<widthCm>奥行き?)|(?<heightCm>高さ|厚さ|厚み))\\s*[:\\s]\\s*約?\\s*${NUM}\\s*${LEN_UNIT}\\s*$`, 'i');

const CM_PER: Record<string, number> = { mm: 0.1, cm: 1, センチ: 1, m: 100, in: 2.54, inch: 2.54, inches: 2.54, インチ: 2.54 };
const KG_PER: Record<string, number> = {
  kg: 1, kilograms: 1, キロ: 1, キログラム: 1, g: 0.001, grams: 0.001, グラム: 0.001, lb: 0.4536, lbs: 0.4536, pounds: 0.4536, oz: 0.02835, ounces: 0.02835,
};

function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[​-‏‪-‮⁠﻿]/g, '')
    .replace(/(\d),(\d{3})(?!\d)/g, '$1$2') // 1,200 g
    .replace(/[ \t ]+/g, ' ');
}

function parseDims(seg: string): SizeCm | null {
  const m = DIMS_RE.exec(seg);
  if (!m) return null;
  // one unit for all three: the last one written ("14.71 x 5.51 x 2.39 cm"), or the first ("30cm×20cm×10cm")
  const unit = (m[6] ?? m[4] ?? m[2])?.toLowerCase();
  const per = unit ? CM_PER[unit] : undefined;
  if (!per) return null;
  const [l, w, h] = [m[1], m[3], m[5]].map((x) => Math.round(Number(x) * per * 10) / 10);
  if (![l, w, h].every((n) => n! >= 0.1 && n! <= 300)) return null;
  return { lengthCm: l!, widthCm: w!, heightCm: h! };
}

/** Reads "幅 : 323mm" into the matching side; the first value per side counts. */
function readSide(line: string, sides: Partial<SizeCm>) {
  const m = SIDE_RE.exec(line);
  if (!m) return;
  const side = (['lengthCm', 'widthCm', 'heightCm'] as const).find((k) => m.groups![k] !== undefined)!;
  const cm = Math.round(Number(m[4]) * CM_PER[m[5]!.toLowerCase()]! * 10) / 10;
  if (cm >= 0.1 && cm <= 300) sides[side] ??= cm;
}

function parseWeight(seg: string): number | null {
  const m = WEIGHT_RE.exec(seg);
  if (!m) return null;
  const per = KG_PER[m[2]!.toLowerCase()];
  if (!per) return null;
  const kg = Number(m[1]) * per;
  return kg >= 0.001 && kg <= 200 ? Math.round(kg * 10000) / 10000 : null;
}

/** First weight/size found per kind; null when the text does not state it. */
export function parseProductSpecs(...texts: (string | null | undefined)[]): ProductSpecs {
  const out: ProductSpecs = { packageSizeCm: null, packageWeightKg: null, itemSizeCm: null, itemWeightKg: null };
  for (const raw of texts) {
    if (!raw) continue;
    const sides: Partial<SizeCm> = {};
    for (const line of normalize(raw).split(/\n+/)) {
      readSide(line, sides);
      const hits = [...line.matchAll(LABEL_RE)];
      hits.forEach((hit, i) => {
        const kind = (Object.keys(hit.groups ?? {}) as Kind[]).find((k) => hit.groups![k] !== undefined);
        if (!kind) return;
        const start = hit.index! + hit[0].length;
        // the value runs to the next label (Rakuten writes "サイズ：… 重量：…" on one line), at most 80 chars
        const end = Math.min(hits[i + 1]?.index ?? line.length, start + 80);
        const seg = line.slice(start, end);
        if (!/^\s*(?:\(.{0,20}?\))?\s*[:：=\t]|^\s+\S/.test(seg) && !/^\s*約?\s*[\dwdhl]/i.test(seg)) return; // "size chart", "サイズ感" etc.
        if (kind === 'pkgDims' || kind === 'itemDims') {
          const dims = parseDims(seg);
          const weight = parseWeight(seg.replace(DIMS_RE, ''));
          if (kind === 'pkgDims') {
            out.packageSizeCm ??= dims;
            out.packageWeightKg ??= weight; // "Package Dimensions : … cm; 21 g"
          } else {
            out.itemSizeCm ??= dims;
            out.itemWeightKg ??= weight;
          }
        } else {
          const weight = parseWeight(seg);
          if (kind === 'pkgWeight') out.packageWeightKg ??= weight;
          else out.itemWeightKg ??= weight;
        }
      });
    }
    const { lengthCm, widthCm, heightCm } = sides;
    if (lengthCm && widthCm && heightCm) out.itemSizeCm ??= { lengthCm, widthCm, heightCm };
  }
  return out;
}

export function hasProductSpecs(s: ProductSpecs): boolean {
  return Boolean(s.packageSizeCm || s.packageWeightKg || s.itemSizeCm || s.itemWeightKg);
}
