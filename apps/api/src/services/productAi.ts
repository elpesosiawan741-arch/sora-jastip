/**
 * AI help for catalog products: fills what the store page did not give (Indonesian name and description,
 * shop category, shipping weight and package size, prohibited-item warning) from page text and product photos.
 * Admin always reviews before publishing; every AI-filled field is marked "AI" in the dashboard.
 */
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { SHOP_CATEGORIES } from '@sora/shared';
import { HttpError } from '../http';

export const productAiSchema = z.object({
  nameId: z.string(),
  descriptionId: z.string(),
  shopCategory: z.enum(SHOP_CATEGORIES),
  unitWeightKg: z.number(),
  /** Packed size of ONE unit in cm (box/package), null when it cannot be judged at all. */
  packageSizeCm: z.object({ lengthCm: z.number(), widthCm: z.number(), heightCm: z.number() }).nullable(),
  /** Only when a price is clearly visible (price tag in a photo, or in the text). */
  priceJpy: z.number().nullable(),
  prohibitedRisk: z.enum(['none', 'check', 'likely']),
  prohibitedNote: z.string(),
  confidence: z.enum(['low', 'medium', 'high']),
  notes: z.string(),
  /** Option group names in Indonesian, same order as the input (empty when the product has no options). */
  optionNamesId: z.array(z.string()),
  /** One entry per input variant (same keys), empty when the product has no variants. */
  variants: z.array(
    z.object({
      key: z.string(),
      /** Option values in Indonesian (colour names translated, sizes kept), same order as optionNamesId. */
      optionsId: z.array(z.string()),
      unitWeightKg: z.number(),
      packageSizeCm: z.object({ lengthCm: z.number(), widthCm: z.number(), heightCm: z.number() }).nullable(),
    }),
  ),
});
export type ProductAiResult = z.infer<typeof productAiSchema>;

export interface ProductAiInput {
  url: string | null;
  storeName: string;
  originalName: string;
  originalDescription: string;
  knownPriceJpy: number | null;
  /** Colours/sizes of the product, when it has more than one. */
  options?: { names: string[]; variants: { key: string; values: string[] }[] } | null;
  images: { data: Buffer; contentType: string }[];
}

export type ProductAi = (input: ProductAiInput) => Promise<{ result: ProductAiResult; model: string; usage: unknown }>;

const SYSTEM = `You prepare product listings for an Indonesian online shop that buys products in Japan and ships them by air cargo.
From the store text and/or photos, write:
- nameId: a short product name for Indonesian shoppers (keep brand and model names, translate the rest to Indonesian, max 80 chars).
- descriptionId: 2-4 short sentences in Indonesian: what it is, size/contents/volume if known, who it suits. No prices, no shipping promises.
- shopCategory: the best matching category code.
- unitWeightKg: realistic shipping weight of ONE unit including retail packaging, in kg. When the text states it ("Package Dimensions …; 21 g",
  梱包重量, 商品の重量, 重量), use that figure (add packaging only to an item-only weight); else estimate.
- packageSizeCm: realistic outer size of ONE unit in its retail packaging (length, width, height in cm). Use sizes in the text when given
  (Package Dimensions, 梱包サイズ, 商品の寸法, サイズ), else estimate from the photos and product type. Air cargo charges bulky light items by volume, so do not underestimate. null only if impossible.
- priceJpy: the Japanese yen price only if clearly visible in a photo (price tag) or the text, else null.
- prohibitedRisk: whether the item may be restricted for air cargo or Indonesian import (aerosols, perfume/alcohol-based liquids,
  lithium batteries, knives, medicines, supplements needing BPOM, food with meat, plants/seeds). "none", "check" or "likely".
- prohibitedNote: one short Indonesian sentence explaining the risk, empty when none.
- confidence and notes (one short Indonesian sentence on what the admin should double-check).
- optionNamesId and variants: only when "options" is given (else empty arrays). optionNamesId = the option names in Indonesian
  (カラー → Warna, サイズ → Ukuran), same order. variants = one entry per given variant, same key: optionsId = its values for
  Indonesian shoppers (translate colour words, e.g. ブラック → Hitam; keep sizes, model codes and numbers as they are), and
  unitWeightKg + packageSizeCm for THAT variant. Variants that differ only in colour weigh the same; bigger sizes, volumes or
  pack counts weigh more. unitWeightKg/packageSizeCm at the top level describe the first variant.
You cannot open links; use only the text and photos given.`;

let client: Anthropic | null = null;

export const claudeProductAi: ProductAi = async (input) => {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new HttpError(503, 'ai_unavailable', 'Fitur AI belum aktif (ANTHROPIC_API_KEY belum diisi). Isi data manual.');
  }
  client ??= new Anthropic({ maxRetries: 2, timeout: 90_000 });
  const model = process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';
  const text = JSON.stringify(
    {
      url: input.url,
      store: input.storeName,
      name: input.originalName,
      description: input.originalDescription.slice(0, 3000),
      priceJpy: input.knownPriceJpy,
      options: input.options ?? null,
      categories: SHOP_CATEGORIES,
    },
    null,
    2,
  );
  const content: Anthropic.ContentBlockParam[] = [
    ...input.images.slice(0, 3).map(
      (img): Anthropic.ImageBlockParam => ({
        type: 'image',
        source: { type: 'base64', media_type: img.contentType as 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif', data: img.data.toString('base64') },
      }),
    ),
    { type: 'text', text: `Product data (JSON):\n${text}` },
  ];
  const response = await client.messages.parse({
    model,
    max_tokens: input.options ? 8000 : 3000,
    system: SYSTEM,
    output_config: { effort: 'low', format: zodOutputFormat(productAiSchema) },
    messages: [{ role: 'user', content }],
  });
  if (response.stop_reason === 'refusal') {
    throw new HttpError(422, 'ai_refused', 'AI tidak bisa memproses produk ini. Isi data manual.');
  }
  if (!response.parsed_output) {
    throw new HttpError(502, 'ai_failed', 'AI tidak mengembalikan data yang valid. Coba lagi atau isi manual.');
  }
  return { result: response.parsed_output, model: response.model, usage: response.usage };
};

let productAi: ProductAi = claudeProductAi;
export const getProductAi = () => productAi;
/** Tests swap in a fake so CI never calls the real API. */
export function setProductAi(fn: ProductAi | null) {
  productAi = fn ?? claudeProductAi;
}

export const AI_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
