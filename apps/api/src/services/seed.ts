/**
 * Writes the INITIAL configuration from the business brief into Firestore,
 * only for settings that don't exist yet. After this, every value is edited
 * by Super Admin in the dashboard; the application never reads these constants.
 *
 *   npm run seed            (uses FIRESTORE_EMULATOR_HOST if set)
 */
import { FieldValue } from 'firebase-admin/firestore';
import { cargoSettingsSchema, DEFAULT_EXPENSE_CATEGORIES, DEFAULT_LEGAL, financeSettingsSchema, generalSettingsSchema, legalSettingsSchema, pricingSettingsSchema } from '@sora/shared';
import { db } from '../firebase';

const INITIAL = {
  pricing: pricingSettingsSchema.parse({
    referenceRate: 110,
    rateBuffer: 2,
    rateMode: 'auto', // updated daily from Frankfurter (ECB), fallback open.er-api.com
    quotationValidityHours: 24,
    tiers: [
      { minIdr: 0, markupPercent: 20 },
      { minIdr: 500_000, markupPercent: 15 },
      { minIdr: 2_000_001, markupPercent: 10 },
    ],
    minMarkupIdr: 50_000,
    tierBasis: 'unit', // decision #2 (2026-12-09): per unit
    categoryRules: [],
    roundingIdr: 1, // pending business decision #10
  }),
  cargo: cargoSettingsSchema.parse({
    customerTariffPerKg: 295_000,
    internalCostPerKg: 230_000,
    volumetricDivisor: 5000,
    weightRounding: 'ceil',
    roundingStepKg: 1, // Langsung (no repack): next whole kg (Awan, 2026-12-15)
    minChargeableKg: 1, // Langsung: 1 kg per order
    varianceTolerancePercent: 5,
    hematEnabled: false, // Hemat vs Langsung (2026-12-15): switched on by Super Admin once the flow is ready
    hematMinChargeableKg: 0.5,
    hematRoundingStepKg: 0.1, // Hemat: per 0.1 kg (partner bills by total batch weight)
    hematPackingAllowancePercent: 10,
    hematPackingAllowanceMinKg: 0.1,
    repackFeeIdr: 0, // still being decided
    hematEtaText: '4–6 minggu',
    langsungEtaText: 'sekitar 2 minggu',
  }),
  general: generalSettingsSchema.parse({
    businessName: 'Sora Jastip',
    whatsappNumber: process.env.SEED_WHATSAPP ?? '6281200000000', // placeholder: replace in dashboard
    supportEmail: '',
    paymentPolicy: 'full_upfront', // decision #1 (2026-12-09)
    paymentMethods: [],
  }),
  finance: financeSettingsSchema.parse({
    expenseCategories: DEFAULT_EXPENSE_CATEGORIES, // decision K (approved 2026-12-09)
    revenueRecognition: 'delivered', // decision #14 (approved 2026-12-09)
  }),
  legal: legalSettingsSchema.parse(DEFAULT_LEGAL), // first drafts; Super Admin edits them in the dashboard
};

export async function seedSettings(log: (msg: string) => void = console.log) {
  for (const [kind, value] of Object.entries(INITIAL)) {
    const ref = db().collection('settings').doc(kind);
    const created = await db().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists) return false;
      tx.set(ref, { value, version: 1, updatedAt: FieldValue.serverTimestamp(), updatedBy: 'seed' });
      tx.set(db().collection('settingsVersions').doc(`${kind}_v1`), {
        kind,
        version: 1,
        value,
        reason: 'Konfigurasi awal',
        createdAt: FieldValue.serverTimestamp(),
        createdBy: 'seed',
      });
      return true;
    });
    log(`${kind}: ${created ? 'created (v1)' : 'already exists, left unchanged'}`);
  }
}

