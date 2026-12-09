import { Router } from 'express';
import { adminItemUpdateSchema, statusChangeSchema } from '@sora/shared';
import { z } from 'zod';
import { parse } from '../../http';
import { requirePermission, requireUser } from '../../middleware/auth';
import { addInternalNote, changeOrderStatus, updateOrderItem } from '../../services/orders';

export const adminOrdersRouter = Router();

adminOrdersRouter.post('/:id/status', requirePermission('orders.status'), async (req, res) => {
  const user = requireUser(req);
  const input = parse(statusChangeSchema, req.body);
  res.json(await changeOrderStatus(user, req.params.id as string, input.to, input.note, input.visibleToCustomer, { ip: req.ip }));
});

adminOrdersRouter.patch('/:id/items/:itemId', requirePermission('orders.edit'), async (req, res) => {
  const user = requireUser(req);
  const patch = parse(adminItemUpdateSchema, req.body);
  res.json(await updateOrderItem(user, req.params.id as string, req.params.itemId as string, patch, req.ip));
});

adminOrdersRouter.post('/:id/notes', requirePermission('orders.read'), async (req, res) => {
  const user = requireUser(req);
  const input = parse(
    z.object({ note: z.string().trim().min(1).max(1000), visibleToCustomer: z.boolean().default(false) }),
    req.body,
  );
  res.status(201).json(await addInternalNote(user, req.params.id as string, input.note, input.visibleToCustomer));
});
