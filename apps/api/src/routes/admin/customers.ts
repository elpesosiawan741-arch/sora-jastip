import { Router } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { customerStatusSchema } from '@sora/shared';
import { db } from '../../firebase';
import { notFound, parse } from '../../http';
import { requirePermission, requireUser } from '../../middleware/auth';
import { writeAudit } from '../../services/audit';

export const adminCustomersRouter = Router();

adminCustomersRouter.patch('/:uid/status', requirePermission('customers.edit'), async (req, res) => {
  const actor = requireUser(req);
  const input = parse(customerStatusSchema, req.body);
  const ref = db().collection('users').doc(req.params.uid as string);
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data()!.role !== 'customer') throw notFound('Pelanggan tidak ditemukan');
    tx.update(ref, { status: input.status, statusReason: input.reason, updatedAt: FieldValue.serverTimestamp() });
    writeAudit(
      tx,
      actor,
      {
        action: 'customer.status',
        targetType: 'user',
        targetId: ref.id,
        before: { status: snap.data()!.status },
        after: { status: input.status },
        meta: { reason: input.reason },
      },
      req.ip,
    );
  });
  res.json({ uid: ref.id, status: input.status });
});
