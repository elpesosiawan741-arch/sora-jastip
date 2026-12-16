import { Router } from 'express';
import { hasPermission, isAutoRate, type CargoSettings, type PricingSettings } from '@sora/shared';
import { env } from '../../env';
import { z } from 'zod';
import { db } from '../../firebase';
import { badRequest, forbidden, parse } from '../../http';
import { requirePermission, requireUser } from '../../middleware/auth';
import { getFxStatus, refreshExchangeRate } from '../../services/fxRate';
import { getSettings, publicCargoView, saveSettings, SETTINGS_KINDS, type SettingsKind } from '../../services/settings';
import { toJson } from '../../services/serialize';

export const adminSettingsRouter = Router();

function kindParam(raw: unknown): SettingsKind {
  if (typeof raw !== 'string' || !(raw in SETTINGS_KINDS)) throw badRequest('Jenis setting tidak dikenal');
  return raw as SettingsKind;
}

/** Daily automatic rate: last fetch, source and error, for Setting Harga. */
adminSettingsRouter.get('/pricing/fx', requirePermission('pricing.read'), async (_req, res) => {
  res.json(await getFxStatus());
});

/** "Perbarui sekarang" button: fetch today's rate immediately (automatic mode only). */
adminSettingsRouter.post('/pricing/fx/refresh', requirePermission('settings.edit'), async (_req, res) => {
  const result = await refreshExchangeRate();
  if (result.status === 'manual') throw badRequest('Kurs sedang mode manual. Ubah ke otomatis dulu.');
  res.json({ result, status: await getFxStatus() });
});

adminSettingsRouter.get('/:kind', async (req, res) => {
  const user = requireUser(req);
  const kind = kindParam(req.params.kind);
  if (kind === 'pricing' && !hasPermission(user.role, 'pricing.read')) throw forbidden();
  const stored = await getSettings<unknown>(kind);
  if (kind === 'cargo' && !hasPermission(user.role, 'cargo.readInternal')) {
    res.json({ ...stored, value: publicCargoView(stored.value as CargoSettings) });
    return;
  }
  res.json(stored);
});

adminSettingsRouter.put('/:kind', requirePermission('settings.edit'), async (req, res) => {
  const user = requireUser(req);
  const kind = kindParam(req.params.kind);
  const body = parse(z.object({ value: z.unknown(), reason: z.string().trim().max(500).default('') }), req.body);
  const before = kind === 'pricing' ? (await getSettings<PricingSettings>('pricing').catch(() => null))?.value : null;
  const saved = await saveSettings(kind, body.value, user, body.reason, req.ip);
  // Switched from manual to automatic: fetch today's rate right away instead of waiting for the next hour.
  if (kind === 'pricing' && before && !isAutoRate(before) && saved && isAutoRate(saved.value as PricingSettings) && !env.isTest) {
    refreshExchangeRate().catch((e) => console.error('[kurs] gagal:', e instanceof Error ? e.message : e));
  }
  res.json(saved);
});

adminSettingsRouter.get('/:kind/versions', requirePermission('settings.edit'), async (req, res) => {
  const kind = kindParam(req.params.kind);
  const snap = await db()
    .collection('settingsVersions')
    .where('kind', '==', kind)
    .orderBy('version', 'desc')
    .limit(50)
    .get();
  res.json(snap.docs.map((d) => ({ id: d.id, ...toJson(d.data()) })));
});
