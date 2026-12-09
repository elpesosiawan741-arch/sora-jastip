import { Router } from 'express';
import {
  courierSchema,
  extraChargeWaiveSchema,
  inspectItemSchema,
  issueResolutionSchema,
  outOfStockSchema,
  purchaseInputSchema,
  receiveItemSchema,
  weighOrderSchema,
} from '@sora/shared';
import { db } from '../../firebase';
import { parse } from '../../http';
import { requirePermission, requireUser } from '../../middleware/auth';
import { inspectItem, markOutOfStock, purchaseItem, receiveItem, resolveIssue, waiveExtraCharge, weighOrder } from '../../services/operations';
import { setCourier } from '../../services/shipments';
import { docJson } from '../../services/serialize';

/** Mounted at /admin/orders */
export const adminOperationsRouter = Router();
const p = (v: unknown) => v as string;

adminOperationsRouter.get('/:id/purchases', requirePermission('purchases.read'), async (req, res) => {
  const snap = await db().collection('purchases').where('orderId', '==', p(req.params.id)).get();
  res.json({ purchases: snap.docs.map((d) => docJson(d)) });
});

adminOperationsRouter.post('/:id/items/:itemId/purchase', requirePermission('purchases.write'), async (req, res) => {
  const user = requireUser(req);
  res.status(201).json(await purchaseItem(user, p(req.params.id), p(req.params.itemId), parse(purchaseInputSchema, req.body), req.ip));
});

adminOperationsRouter.post('/:id/items/:itemId/out-of-stock', requirePermission('purchases.write'), async (req, res) => {
  const user = requireUser(req);
  res.json(await markOutOfStock(user, p(req.params.id), p(req.params.itemId), parse(outOfStockSchema, req.body ?? {}).note, req.ip));
});

adminOperationsRouter.post('/:id/items/:itemId/receive', requirePermission('warehouse.write'), async (req, res) => {
  const user = requireUser(req);
  res.json(await receiveItem(user, p(req.params.id), p(req.params.itemId), parse(receiveItemSchema, req.body ?? {}), req.ip));
});

adminOperationsRouter.post('/:id/items/:itemId/inspect', requirePermission('warehouse.write'), async (req, res) => {
  const user = requireUser(req);
  res.json(await inspectItem(user, p(req.params.id), p(req.params.itemId), parse(inspectItemSchema, req.body), req.ip));
});

adminOperationsRouter.post('/:id/items/:itemId/resolve-issue', requirePermission('issues.resolve'), async (req, res) => {
  const user = requireUser(req);
  res.json(await resolveIssue(user, p(req.params.id), p(req.params.itemId), parse(issueResolutionSchema, req.body), req.ip));
});

adminOperationsRouter.post('/:id/weigh', requirePermission('warehouse.write'), async (req, res) => {
  const user = requireUser(req);
  res.json(await weighOrder(user, p(req.params.id), parse(weighOrderSchema, req.body), req.ip));
});

adminOperationsRouter.post('/:id/extra-charge/waive', requirePermission('charges.waive'), async (req, res) => {
  const user = requireUser(req);
  res.json(await waiveExtraCharge(user, p(req.params.id), parse(extraChargeWaiveSchema, req.body).reason, req.ip));
});

adminOperationsRouter.post('/:id/courier', requirePermission('orders.status'), async (req, res) => {
  const user = requireUser(req);
  const input = parse(courierSchema, req.body);
  res.json(await setCourier(user, p(req.params.id), input.courier, input.trackingNo, input.note, req.ip));
});
