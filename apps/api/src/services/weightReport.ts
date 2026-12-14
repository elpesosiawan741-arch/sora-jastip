/**
 * "Prediksi vs Berat Asli": quoted (AI / manual / catalog) cargo weight vs the weight measured at the weigh step.
 * Read-only; uses the cargo rules each quotation was priced with.
 */
import type { DocumentData, DocumentSnapshot } from 'firebase-admin/firestore';
import {
  breakEvenPercent,
  summarizeWeightAccuracy,
  weightAccuracy,
  type CargoSettings,
  type WeightAccuracyFlag,
  type WeightEstimateSource,
} from '@sora/shared';
import { db } from '../firebase';
import { toJson } from './serialize';
import { getCargo } from './settings';

export interface WeightAccuracyRow {
  orderId: string;
  orderNo: string;
  customerName: string;
  orderSource: 'request' | 'store';
  estimateSource: WeightEstimateSource;
  weighedAt: string;
  aiPredictedKg: number | null;
  quotedWeightKg: number;
  quotedVolumetricKg: number;
  quotedChargeableKg: number;
  actualWeightKg: number;
  actualVolumetricKg: number;
  actualChargeableKg: number;
  differenceKg: number;
  differencePercent: number | null;
  rawDifferencePercent: number | null;
  flag: WeightAccuracyFlag;
  quotedCargoIdr: number;
  actualCargoIdr: number;
  extraChargeIdr: number;
  extraChargeStatus: string | null;
  creditIdr: number;
  plannedMarginIdr: number;
  actualMarginIdr: number;
  marginImpactIdr: number;
  marginWithoutExtraIdr: number;
}

const SOURCES: WeightEstimateSource[] = ['ai', 'ai_edited', 'manual', 'store_catalog'];

async function getAllDocs(col: string, ids: string[]): Promise<Map<string, DocumentSnapshot>> {
  const out = new Map<string, DocumentSnapshot>();
  const unique = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 300) {
    const refs = unique.slice(i, i + 300).map((id) => db().collection(col).doc(id));
    if (refs.length === 0) continue;
    for (const s of await db().getAll(...refs)) out.set(s.id, s);
  }
  return out;
}

export async function weightAccuracyReport(from: Date | null, to: Date | null) {
  let q = db().collection('orders').where('cargoActual.weighedAt', '>=', from ?? new Date(0));
  if (to) q = q.where('cargoActual.weighedAt', '<', to);
  const [snap, current] = await Promise.all([q.get(), getCargo()]);
  const orders = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as DocumentData & { id: string });
  const internals = await getAllDocs('quotationInternals', orders.map((o) => o.currentQuotationId as string));
  const aiIds = [...internals.values()].map((s) => s.data()?.aiEstimateId as string).filter(Boolean);
  const ai = await getAllDocs('aiEstimates', aiIds);

  const rows: WeightAccuracyRow[] = [];
  for (const o of orders) {
    const internal = internals.get(o.currentQuotationId as string)?.data();
    const qc = internal?.cargo as DocumentData | undefined;
    const ca = o.cargoActual as DocumentData | undefined;
    if (!qc || !ca) continue;
    const rules: CargoSettings = { ...current.value, ...((internal?.cargoSnapshot as CargoSettings | undefined) ?? {}) };
    const rawSource = (internal?.cargoEstimateSource as string | null) ?? null;
    const estimateSource: WeightEstimateSource = SOURCES.includes(rawSource as WeightEstimateSource) ? (rawSource as WeightEstimateSource) : 'unknown';
    const aiOut = internal?.aiEstimateId ? (ai.get(internal.aiEstimateId as string)?.data()?.output as DocumentData | undefined) : undefined;
    const aiPredictedKg = (aiOut?.package?.totalWeightKg as number | undefined) ?? null;
    const charge = o.extraCharge as DocumentData | null | undefined;
    const extraChargeIdr = charge && !['rejected', 'waived'].includes(charge.status as string) ? ((charge.amountIdr as number) ?? 0) : 0;
    const creditIdr = ca.outcome === 'credit' ? Math.max(0, -(ca.differenceIdr as number)) : 0;
    const input = {
      quoted: {
        estimatedWeightKg: qc.estimatedWeightKg as number,
        volumetricKg: (qc.volumetricKg as number | undefined) ?? 0,
        chargeableKg: qc.chargeableKg as number,
        amountIdr: qc.amountIdr as number,
      },
      actual: {
        weightKg: ca.weightKg as number,
        volumetricKg: (ca.volumetricKg as number | undefined) ?? 0,
        chargeableKg: ca.chargeableKg as number,
        amountIdr: ca.amountIdr as number,
      },
      aiPredictedKg,
      internalCostPerKg: rules.internalCostPerKg,
      customerTariffPerKg: rules.customerTariffPerKg,
      tolerancePercent: rules.varianceTolerancePercent,
      extraChargeIdr,
      creditIdr,
    };
    const r = weightAccuracy(input);
    rows.push({
      orderId: o.id,
      orderNo: o.orderNo as string,
      customerName: (o.customerName as string) ?? '',
      orderSource: o.source === 'store' ? 'store' : 'request',
      estimateSource,
      weighedAt: toJson<string>(ca.weighedAt),
      aiPredictedKg,
      quotedWeightKg: input.quoted.estimatedWeightKg,
      quotedVolumetricKg: input.quoted.volumetricKg,
      quotedChargeableKg: input.quoted.chargeableKg,
      actualWeightKg: input.actual.weightKg,
      actualVolumetricKg: input.actual.volumetricKg,
      actualChargeableKg: input.actual.chargeableKg,
      quotedCargoIdr: input.quoted.amountIdr,
      actualCargoIdr: input.actual.amountIdr,
      extraChargeIdr,
      extraChargeStatus: (charge?.status as string | undefined) ?? null,
      creditIdr,
      ...r,
    });
  }
  rows.sort((a, b) => b.weighedAt.localeCompare(a.weighedAt));
  const c = current.value;
  return {
    period: { from: from?.toISOString() ?? null, to: to?.toISOString() ?? null },
    rules: {
      tolerancePercent: c.varianceTolerancePercent,
      breakEvenPercent: breakEvenPercent(c.customerTariffPerKg, c.internalCostPerKg),
      customerTariffPerKg: c.customerTariffPerKg,
      internalCostPerKg: c.internalCostPerKg,
    },
    summary: summarizeWeightAccuracy(rows),
    bySource: (['ai', 'ai_edited', 'manual', 'store_catalog', 'unknown'] as const)
      .map((s) => ({ source: s, ...summarizeWeightAccuracy(rows.filter((r) => r.estimateSource === s)) }))
      .filter((s) => s.orders > 0),
    rows,
  };
}
