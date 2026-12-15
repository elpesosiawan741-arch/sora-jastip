import { Router } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { storeCartSchema, storeCheckoutSchema } from '@sora/shared';
import { parse } from '../http';
import { authenticate, requireUser } from '../middleware/auth';
import { checkoutStore, getCatalogProduct, listCatalog, quoteCart } from '../services/products';
import { env } from '../env';

/** Public shop: catalog and cart quote need no login; checkout does. */
export const storeRouter = Router();

const quoteLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: env.isTest ? 1000 : 60,
  keyGenerator: (req) => ipKeyGenerator(req.ip ?? '0.0.0.0'),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'rate_limited', message: 'Terlalu banyak permintaan. Coba lagi sebentar.' } },
});

const checkoutLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: env.isTest ? 1000 : 20,
  keyGenerator: (req) => req.user?.uid ?? ipKeyGenerator(req.ip ?? '0.0.0.0'),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'rate_limited', message: 'Terlalu banyak pesanan. Coba lagi nanti.' } },
});

storeRouter.get('/products', async (_req, res) => {
  res.set('Cache-Control', 'public, max-age=60');
  res.json(await listCatalog());
});

storeRouter.get('/products/:slug', async (req, res) => {
  res.set('Cache-Control', 'public, max-age=60');
  res.json(await getCatalogProduct(String(req.params.slug)));
});

storeRouter.post('/quote', quoteLimiter, async (req, res) => {
  const { items, shippingMode } = parse(storeCartSchema, req.body);
  res.json(await quoteCart(items, shippingMode));
});

storeRouter.post('/checkout', authenticate, checkoutLimiter, async (req, res) => {
  const user = requireUser(req);
  const input = parse(storeCheckoutSchema, req.body);
  res.status(201).json(await checkoutStore(user, input));
});
