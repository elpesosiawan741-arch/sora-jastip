import { Router } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { aiEstimateRequestSchema } from '@sora/shared';
import { parse } from '../../http';
import { requirePermission, requireUser } from '../../middleware/auth';
import { estimateOrderWeight } from '../../services/ai';
import { env } from '../../env';

export const adminAiRouter = Router();

const aiLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: env.isTest ? 1000 : 60,
  keyGenerator: (req) => req.user?.uid ?? ipKeyGenerator(req.ip ?? '0.0.0.0'),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'rate_limited', message: 'Terlalu banyak permintaan AI. Coba lagi nanti.' } },
});

adminAiRouter.post('/estimate-weight', requirePermission('quotations.create'), aiLimiter, async (req, res) => {
  const user = requireUser(req);
  const { orderId } = parse(aiEstimateRequestSchema, req.body);
  res.json(await estimateOrderWeight(user, orderId));
});
