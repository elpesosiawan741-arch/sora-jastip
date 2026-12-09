import { Router } from 'express';
import { db } from '../../firebase';
import { requirePermission } from '../../middleware/auth';
import { toJson } from '../../services/serialize';

export const adminAuditRouter = Router();

adminAuditRouter.get('/', requirePermission('audit.read'), async (req, res) => {
  const limit = Math.min(Number(req.query.limit ?? 100) || 100, 500);
  const snap = await db().collection('auditLogs').orderBy('createdAt', 'desc').limit(limit).get();
  res.json(snap.docs.map((d) => ({ id: d.id, ...toJson(d.data()) })));
});
