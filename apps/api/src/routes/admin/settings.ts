import { Router } from 'express';
import { hasPermission, type CargoSettings } from '@sora/shared';
import { z } from 'zod';
import { db } from '../../firebase';
import { badRequest, forbidden, parse } from '../../http';
import { requirePermission, requireUser } from '../../middleware/auth';
import { getSettings, publicCargoView, saveSettings, SETTINGS_KINDS, type SettingsKind } from '../../services/settings';
import { toJson } from '../../services/serialize';

export const adminSettingsRouter = Router();

function kindParam(raw: unknown): SettingsKind {
  if (typeof raw !== 'string' || !(raw in SETTINGS_KINDS)) throw badRequest('Jenis setting tidak dikenal');
  return raw as SettingsKind;
}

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
  res.json(await saveSettings(kind, body.value, user, body.reason, req.ip));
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
