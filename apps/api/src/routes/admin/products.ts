import { Router } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { productCaptureSchema, productImportSchema, productManualCreateSchema, productStatusSchema, productUpdateSchema } from '@sora/shared';
import { z } from 'zod';
import { parse } from '../../http';
import { requirePermission, requireUser } from '../../middleware/auth';
import {
  aiFillProduct,
  createManualProduct,
  getProductAdmin,
  importProduct,
  listProductsAdmin,
  previewProductPrices,
  setProductStatus,
  updateProduct,
} from '../../services/products';
import { env } from '../../env';

export const adminProductsRouter = Router();

const heavyLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: env.isTest ? 1000 : 120,
  keyGenerator: (req) => req.user?.uid ?? ipKeyGenerator(req.ip ?? '0.0.0.0'),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'rate_limited', message: 'Terlalu banyak impor/AI. Coba lagi nanti.' } },
});

adminProductsRouter.get('/', requirePermission('products.read'), async (_req, res) => {
  res.json({ products: await listProductsAdmin() });
});

adminProductsRouter.post('/import', requirePermission('products.write'), heavyLimiter, async (req, res) => {
  const user = requireUser(req);
  const { url } = parse(productImportSchema, req.body);
  res.status(201).json(await importProduct(user, url, req.ip));
});

/** Page captured by the "Kirim ke Sora" bookmark in the admin's own browser (shops block our server). */
adminProductsRouter.post('/import-page', requirePermission('products.write'), heavyLimiter, async (req, res) => {
  const user = requireUser(req);
  const captured = parse(productCaptureSchema, req.body);
  res.status(201).json(await importProduct(user, captured.url, req.ip, captured));
});

adminProductsRouter.post('/', requirePermission('products.write'), async (req, res) => {
  const user = requireUser(req);
  const input = parse(productManualCreateSchema, req.body ?? {});
  res.status(201).json(await createManualProduct(user, input, req.ip));
});

const previewSchema = z.object({
  domesticShippingJpy: z.coerce.number().int().min(0).max(100_000).default(0),
  category: z.string().max(50).default(''),
  variants: z
    .array(
      z.object({
        priceJpy: z.coerce.number().min(0).max(10_000_000),
        weightKg: z.coerce.number().min(0).max(100),
        lengthCm: z.coerce.number().min(0).max(300).nullable().optional(),
        widthCm: z.coerce.number().min(0).max(300).nullable().optional(),
        heightCm: z.coerce.number().min(0).max(300).nullable().optional(),
      }),
    )
    .max(30),
});

adminProductsRouter.post('/price-preview', requirePermission('products.read'), async (req, res) => {
  res.json({ prices: await previewProductPrices(parse(previewSchema, req.body)) });
});

adminProductsRouter.get('/:id', requirePermission('products.read'), async (req, res) => {
  res.json(await getProductAdmin(req.params.id as string));
});

adminProductsRouter.patch('/:id', requirePermission('products.write'), async (req, res) => {
  const user = requireUser(req);
  await updateProduct(user, req.params.id as string, parse(productUpdateSchema, req.body), req.ip);
  res.json(await getProductAdmin(req.params.id as string));
});

adminProductsRouter.post('/:id/status', requirePermission('products.write'), async (req, res) => {
  const user = requireUser(req);
  const { status } = parse(productStatusSchema, req.body);
  await setProductStatus(user, req.params.id as string, status, req.ip);
  res.json(await getProductAdmin(req.params.id as string));
});

adminProductsRouter.post('/:id/ai', requirePermission('products.write'), heavyLimiter, async (req, res) => {
  const user = requireUser(req);
  res.json(await aiFillProduct(user, req.params.id as string, req.ip));
});
