import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { createOrderSchema } from '@sora/shared';
import { z } from 'zod';
import { parse } from '../http';
import { requireUser } from '../middleware/auth';
import { changeOrderStatus, createOrder } from '../services/orders';
import { env } from '../env';

export const ordersRouter = Router();

const createLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: env.isTest ? 1000 : 20,
  keyGenerator: (req) => req.user?.uid ?? req.ip ?? 'anon',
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
