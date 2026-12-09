import { Router } from 'express';
import { PAYMENT_STATUSES, paymentRejectSchema, paymentVerifySchema } from '@sora/shared';
import { z } from 'zod';
import { parse } from '../../http';
import { requirePermission, requireUser } from '../../middleware/auth';
import { listPayments, rejectPayment, verifyPayment } from '../../services/payments';

export const adminPaymentsRouter = Router();

adminPaymentsRouter.get('/', requirePermission('payments.read'), async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(PAYMENT_STATUSES).optional() }), req.query);
  res.json({ payments: await listPayments(status) });
});

adminPaymentsRouter.post('/:id/verify', requirePermission('payments.verify'), async (req, res) => {
  const user = requireUser(req);
  const input = parse(paymentVerifySchema, req.body);
  res.json(await verifyPayment(user, req.params.id as string, input.receivedAmountIdr, input.note, req.ip));
});

adminPaymentsRouter.post('/:id/reject', requirePermission('payments.verify'), async (req, res) => {
  const user = requireUser(req);
  const input = parse(paymentRejectSchema, req.body);
  res.json(await rejectPayment(user, req.params.id as string, input.reason, req.ip));
});
