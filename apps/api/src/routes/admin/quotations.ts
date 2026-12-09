import { Router } from 'express';
import { quotationInputSchema } from '@sora/shared';
import { parse } from '../../http';
import { requirePermission, requireUser } from '../../middleware/auth';
import { createQuotation, getQuotationInternal, previewQuotation } from '../../services/quotations';

/** Mounted at /admin/orders/:orderId/quotations */
export const adminQuotationsRouter = Router({ mergeParams: true });

adminQuotationsRouter.post('/preview', requirePermission('quotations.create'), async (req, res) => {
  const user = requireUser(req);
  const input = parse(quotationInputSchema, req.body);
  res.json(await previewQuotation(user, (req.params as Record<string, string>).orderId!, input));
});

adminQuotationsRouter.post('/', requirePermission('quotations.create'), async (req, res) => {
  const user = requireUser(req);
  const input = parse(quotationInputSchema, req.body);
  res.status(201).json(await createQuotation(user, (req.params as Record<string, string>).orderId!, input, req.ip));
});

adminQuotationsRouter.get('/:quotationId/internal', requirePermission('pricing.read'), async (req, res) => {
  const user = requireUser(req);
  const data = await getQuotationInternal(req.params.quotationId as string, user);
  if (data.orderId !== (req.params as Record<string, string>).orderId) {
    res.status(404).json({ error: { code: 'not_found', message: 'Penawaran tidak ditemukan' } });
    return;
  }
  res.json(data);
});
