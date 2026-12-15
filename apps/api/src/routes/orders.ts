import { Router } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { createOrderSchema, extraChargeDecisionSchema, paymentSubmitSchema, quotationAcceptSchema, quotationRejectSchema } from '@sora/shared';
import { z } from 'zod';
import { parse } from '../http';
import { requireUser } from '../middleware/auth';
import { changeOrderStatus, createOrder } from '../services/orders';
import { decideQuotation } from '../services/quotations';
import { submitPayment } from '../services/payments';
import { decideExtraCharge } from '../services/operations';
import { env } from '../env';

export const ordersRouter = Router();

const createLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: env.isTest ? 1000 : 20,
  keyGenerator: (req) => req.user?.uid ?? ipKeyGenerator(req.ip ?? '0.0.0.0'),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'rate_limited', message: 'Terlalu banyak request. Coba lagi nanti.' } },
});

/** Customer submits a product request. Staff use the admin endpoints instead. */
ordersRouter.post('/', createLimiter, async (req, res) => {
  const user = requireUser(req);
  const input = parse(createOrderSchema, req.body);
  const result = await createOrder(user, input);
  res.status(201).json(result);
});

ordersRouter.post('/:id/cancel', async (req, res) => {
  const user = requireUser(req);
  const { reason } = parse(z.object({ reason: z.string().max(500).optional().default('') }), req.body ?? {});
  const result = await changeOrderStatus(user, req.params.id, 'cancelled', reason ? `Dibatalkan pelanggan: ${reason}` : 'Dibatalkan pelanggan', true, {
    asCustomer: true,
  });
  res.json(result);
});

ordersRouter.post('/:id/quotations/:quotationId/accept', async (req, res) => {
  const user = requireUser(req);
  const { shippingMode } = parse(quotationAcceptSchema, req.body ?? {});
  res.json(await decideQuotation(user, req.params.id as string, req.params.quotationId as string, 'accept', '', shippingMode));
});

ordersRouter.post('/:id/quotations/:quotationId/reject', async (req, res) => {
  const user = requireUser(req);
  const { reason } = parse(quotationRejectSchema, req.body ?? {});
  res.json(await decideQuotation(user, req.params.id as string, req.params.quotationId as string, 'reject', reason));
});

const paymentLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: env.isTest ? 1000 : 20,
  keyGenerator: (req) => req.user?.uid ?? ipKeyGenerator(req.ip ?? '0.0.0.0'),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'rate_limited', message: 'Terlalu banyak request. Coba lagi nanti.' } },
});

ordersRouter.post('/:id/payments', paymentLimiter, async (req, res) => {
  const user = requireUser(req);
  const input = parse(paymentSubmitSchema, req.body);
  res.status(201).json(await submitPayment(user, req.params.id as string, input));
});

ordersRouter.post('/:id/extra-charge/accept', async (req, res) => {
  const user = requireUser(req);
  res.json(await decideExtraCharge(user, req.params.id as string, 'accept', ''));
});

ordersRouter.post('/:id/extra-charge/reject', async (req, res) => {
  const user = requireUser(req);
  const { reason } = parse(extraChargeDecisionSchema, req.body ?? {});
  res.json(await decideExtraCharge(user, req.params.id as string, 'reject', reason));
});
