import express, { Router } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './env';
import { errorHandler, notFoundHandler } from './http';
import { authenticate, requireStaff } from './middleware/auth';
import { publicRouter } from './routes/public';
import { meRouter } from './routes/me';
import { ordersRouter } from './routes/orders';
import { adminOrdersRouter } from './routes/admin/orders';
import { adminCustomersRouter } from './routes/admin/customers';
import { adminSettingsRouter } from './routes/admin/settings';
import { adminPricingRouter } from './routes/admin/pricing';
import { adminUsersRouter } from './routes/admin/users';
import { adminAuditRouter } from './routes/admin/audit';
import { adminQuotationsRouter } from './routes/admin/quotations';
import { adminPaymentsRouter } from './routes/admin/payments';
import { adminAiRouter } from './routes/admin/ai';
import { adminOperationsRouter } from './routes/admin/operations';
import { adminShipmentsRouter } from './routes/admin/shipments';
import { adminFinanceRouter } from './routes/admin/finance';
import { adminProductsRouter } from './routes/admin/products';
import { storeRouter } from './routes/store';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (env.trustProxy) app.set('trust proxy', env.trustProxy);
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || env.corsOrigins.includes(origin)),
      credentials: false,
      maxAge: 600,
    }),
  );
  // product pages captured in the admin's browser carry page metadata and text, so that one route takes more
  const smallJson = express.json({ limit: '100kb' });
  const captureJson = express.json({ limit: '1mb' });
  app.use((req, res, next) => (req.path === '/api/v1/admin/products/import-page' ? captureJson : smallJson)(req, res, next));

  if (!env.isTest) {
    app.use((req, res, next) => {
      const start = Date.now();
      res.on('finish', () => console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - start}ms`));
      next();
    });
  }

  const v1 = Router();
  v1.get('/health', (_req, res) => {
    res.json({ ok: true });
  });
  v1.use('/public', publicRouter);
  v1.use('/store', storeRouter);
  v1.use('/me', authenticate, meRouter);
  v1.use('/orders', authenticate, ordersRouter);

  const admin = Router();
  admin.use(authenticate, requireStaff);
  admin.use('/orders/:orderId/quotations', adminQuotationsRouter);
  admin.use('/orders', adminOrdersRouter);
  admin.use('/orders', adminOperationsRouter);
  admin.use('/shipments', adminShipmentsRouter);
  admin.use('/', adminFinanceRouter);
  admin.use('/payments', adminPaymentsRouter);
  admin.use('/ai', adminAiRouter);
  admin.use('/products', adminProductsRouter);
  admin.use('/customers', adminCustomersRouter);
  admin.use('/settings', adminSettingsRouter);
  admin.use('/pricing', adminPricingRouter);
  admin.use('/users', adminUsersRouter);
  admin.use('/audit', adminAuditRouter);
  v1.use('/admin', admin);

  app.use('/api/v1', v1);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
