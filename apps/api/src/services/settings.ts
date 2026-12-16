import { FieldValue } from 'firebase-admin/firestore';
import {
  cargoSettingsSchema,
  financeSettingsSchema,
  legalSettingsSchema,
  generalSettingsSchema,
  isAutoRate,
  pricingSettingsSchema,
  validatePricingSettings,
  type CargoSettings,
  type PricingSettings,
} from '@sora/shared';
import type { z } from 'zod';
import { db } from '../firebase';
import { badRequest, HttpError } from '../http';
import type { AuthUser } from '../middleware/auth';
import { writeAudit } from './audit';
import { toJson } from './serialize';

export const SETTINGS_KINDS = {
  pricing: pricingSettingsSchema,
  cargo: cargoSettingsSchema,
  general: generalSettingsSchema,
  finance: financeSettingsSchema,
  legal: legalSettingsSchema,
} as const;

export type SettingsKind = keyof typeof SETTINGS_KINDS;
export type GeneralSettings = z.output<typeof generalSettingsSchema>;

export interface StoredSettings<T> {
  value: T;
  version: number;
  updatedAt: string | null;
  updatedBy: string | null;
}

export async function getSettings<T>(kind: SettingsKind): Promise<StoredSettings<T>> {
  const snap = await db().collection('settings').doc(kind).get();
  if (!snap.exists) {
    throw new HttpError(503, 'settings_missing', `Setting "${kind}" belum diisi. Jalankan seed atau isi lewat dashboard.`);
  }
  return toJson<StoredSettings<T>>(snap.data());
}

export const getPricing = () => getSettings<PricingSettings>('pricing');
export const getCargo = () => getSettings<CargoSettings>('cargo');
export const getGeneral = () => getSettings<GeneralSettings>('general');

/**
 * Saves a new version of a settings document. The previous value is kept in settingsVersions,
 * so quotations can reference the exact version they were priced with.
 *
 * `input` may be a function of the current value (read inside the transaction), so automatic
 * updates never overwrite an admin change made a moment earlier. Returning null skips the save.
 */
export async function saveSettings(
  kind: SettingsKind,
  input: unknown | ((current: unknown) => unknown | null),
  actor: AuthUser,
  reason: string,
  ip?: string,
): Promise<StoredSettings<unknown> | null> {
  const ref = db().collection('settings').doc(kind);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const prev = snap.exists ? snap.data()! : null;
    const raw = typeof input === 'function' ? (input as (c: unknown) => unknown | null)(prev?.value ?? null) : input;
    if (raw === null) return null;
    const parsed = SETTINGS_KINDS[kind].safeParse(raw);
    if (!parsed.success) {
      throw badRequest(
        'Setting tidak valid',
        parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      );
    }
    const value = parsed.data;
    if (kind === 'pricing') {
      const p = value as PricingSettings;
      // In automatic mode the reference rate belongs to the daily update: a form opened
      // before today's update must not put yesterday's rate back.
      if (typeof input !== 'function' && isAutoRate(p) && prev?.value?.referenceRate) {
        p.referenceRate = prev.value.referenceRate as number;
      }
      const problems = validatePricingSettings(p);
      if (problems.length) throw badRequest(problems.join('; '));
    }

    const version = ((prev?.version as number | undefined) ?? 0) + 1;
    const doc = { value, version, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid };
    tx.set(ref, doc);
    tx.set(db().collection('settingsVersions').doc(`${kind}_v${version}`), {
      kind,
      version,
      value,
      reason,
      createdAt: FieldValue.serverTimestamp(),
      createdBy: actor.uid,
    });
    writeAudit(
      tx,
      actor,
      {
        action: `settings.${kind}.update`,
        targetType: 'settings',
        targetId: kind,
        before: prev?.value ?? null,
        after: value,
        meta: { version, reason },
      },
      ip,
    );
    return { value, version, updatedAt: new Date().toISOString(), updatedBy: actor.uid };
  });
}

/** Strips internal cargo cost for roles that must not see it. */
export function publicCargoView(c: CargoSettings): Omit<CargoSettings, 'internalCostPerKg'> {
  const { internalCostPerKg: _hidden, ...rest } = c;
  return rest;
}
