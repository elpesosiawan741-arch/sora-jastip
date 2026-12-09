/**
 * AI-assisted weight and size estimate for quotations (business decision #5).
 * The model only sees text the customer and admin typed; product URLs are passed as text
 * and never fetched by our server (SSRF rule). Admin always reviews the numbers before sending.
 */
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import { db } from '../firebase';
import { HttpError, notFound } from '../http';
import type { AuthUser } from '../middleware/auth';

export const weightEstimateSchema = z.object({
  items: z.array(
    z.object({
      position: z.number().int(),
      unitWeightKg: z.number(),
      confidence: z.enum(['low', 'medium', 'high']),
      reasoning: z.string(),
    }),
  ),
  package: z.object({
    totalWeightKg: z.number(),
    lengthCm: z.number(),
    widthCm: z.number(),
    heightCm: z.number(),
  }),
  notes: z.string(),
});
export type WeightEstimate = z.infer<typeof weightEstimateSchema>;

export interface EstimateItem {
  position: number;
  name: string;
  url: string;
  marketplace: string;
  quantity: number;
  size: string;
  color: string;
  variation: string;
  notes: string;
  category: string;
}

export type WeightEstimator = (items: EstimateItem[]) => Promise<{ estimate: WeightEstimate; model: string; usage: unknown }>;

const SYSTEM = `You estimate shipping weight and box size for products bought in Japan and sent by air cargo to Indonesia.
For each product give the realistic unit weight in kg including its retail packaging. Then give one consolidated package:
total weight (sum of unit weight x quantity plus about 5-10% for outer box and padding) and outer box dimensions in cm.
Use only the text provided; you cannot open the links. When the description is vague, pick a typical value for that
product type and mark confidence low. Write reasoning and notes in Indonesian, one short sentence each.`;

let client: Anthropic | null = null;

export const claudeEstimator: WeightEstimator = async (items) => {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new HttpError(503, 'ai_unavailable', 'Fitur AI belum aktif (ANTHROPIC_API_KEY belum diisi). Isi berat manual.');
  }
  client ??= new Anthropic({ maxRetries: 2, timeout: 60_000 });
  const model = process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';
  const response = await client.messages.parse({
    model,
    max_tokens: 4000,
    system: SYSTEM,
    output_config: { effort: 'low', format: zodOutputFormat(weightEstimateSchema) },
    messages: [{ role: 'user', content: `Products (JSON):\n${JSON.stringify(items, null, 2)}` }],
  });
  if (response.stop_reason === 'refusal') {
    throw new HttpError(422, 'ai_refused', 'AI tidak bisa memberi estimasi untuk produk ini. Isi berat manual.');
  }
  if (!response.parsed_output) {
    throw new HttpError(502, 'ai_failed', 'AI tidak mengembalikan estimasi yang valid. Coba lagi atau isi manual.');
  }
  return { estimate: response.parsed_output, model: response.model, usage: response.usage };
};

let estimator: WeightEstimator = claudeEstimator;
/** Tests swap in a fake so CI never calls the real API. */
export function setWeightEstimator(fn: WeightEstimator | null) {
  estimator = fn ?? claudeEstimator;
}

const clampKg = (n: number) => Math.min(500, Math.max(0.01, Math.round(n * 100) / 100));
const clampCm = (n: number) => Math.min(500, Math.max(1, Math.round(n)));

export async function estimateOrderWeight(actor: AuthUser, orderId: string) {
  const orderRef = db().collection('orders').doc(orderId);
  const [orderSnap, itemsSnap] = await Promise.all([orderRef.get(), orderRef.collection('items').orderBy('position').get()]);
  if (!orderSnap.exists) throw notFound('Order tidak ditemukan');
  const items: EstimateItem[] = itemsSnap.docs
    .map((d) => d.data())
    .filter((i) => i.productStatus !== 'cancelled')
    .map((i) => ({
      position: i.position as number,
      name: (i.name as string) ?? '',
      url: (i.url as string) ?? '',
      marketplace: (i.marketplace as string) ?? '',
      quantity: i.quantity as number,
      size: (i.size as string) ?? '',
      color: (i.color as string) ?? '',
      variation: (i.variation as string) ?? '',
      notes: (i.notes as string) ?? '',
      category: (i.category as string) ?? '',
    }));
  if (items.length === 0) throw notFound('Order tidak punya produk');

  let result;
  try {
    result = await estimator(items);
  } catch (e) {
    if (e instanceof HttpError) throw e;
    console.error('[ai] estimate failed', e);
    throw new HttpError(502, 'ai_failed', 'AI sedang tidak bisa dihubungi. Coba lagi atau isi berat manual.');
  }
  const est = result.estimate;
  const clean: WeightEstimate = {
    items: est.items.map((i) => ({ ...i, unitWeightKg: clampKg(i.unitWeightKg) })),
    package: {
      totalWeightKg: clampKg(est.package.totalWeightKg),
      lengthCm: clampCm(est.package.lengthCm),
      widthCm: clampCm(est.package.widthCm),
      heightCm: clampCm(est.package.heightCm),
    },
    notes: est.notes,
  };
  const ref = db().collection('aiEstimates').doc();
  await ref.set({
    orderId,
    kind: 'weight',
    model: result.model,
    input: items,
    output: clean,
    usage: result.usage ?? null,
    createdBy: actor.uid,
    createdAt: FieldValue.serverTimestamp(),
  });
  return { id: ref.id, model: result.model, ...clean };
}
