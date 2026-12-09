import { Router } from 'express';
import { shipmentCostSchema, shipmentCreateSchema, shipmentOrderSchema, shipmentStatusSchema } from '@sora/shared';
import { parse } from '../../http';
import { requirePermission, requireUser } from '../../middleware/auth';
import {
  addOrderToShipment,
  addShipmentCost,
  changeShipmentStatus,
  createShipment,
  listShipmentCosts,
  listShipments,
  removeOrderFromShipment,
} from '../../services/shipments';

export const adminShipmentsRouter = Router();
const p = (v: unknown) => v as string;

adminShipmentsRouter.get('/', requirePermission('orders.read'), async (_req, res) => {
  res.json({ shipments: await listShipments() });
});

adminShipmentsRouter.post('/', requirePermission('shipments.write'), async (req, res) => {
  const user = requireUser(req);
  const input = parse(shipmentCreateSchema, req.body ?? {});
  res.status(201).json(await createShipment(user, input.partnerRef, input.note, req.ip));
});

adminShipmentsRouter.post('/:id/orders', requirePermission('shipments.write'), async (req, res) => {
  const user = requireUser(req);
  res.json(await addOrderToShipment(user, p(req.params.id), parse(shipmentOrderSchema, req.body).orderId, req.ip));
});

adminShipmentsRouter.delete('/:id/orders/:orderId', requirePermission('shipments.write'), async (req, res) => {
  const user = requireUser(req);
  res.json(await removeOrderFromShipment(user, p(req.params.id), p(req.params.orderId), req.ip));
});

adminShipmentsRouter.post('/:id/status', requirePermission('shipments.write'), async (req, res) => {
  const user = requireUser(req);
  const input = parse(shipmentStatusSchema, req.body);
  res.json(await changeShipmentStatus(user, p(req.params.id), input.to, input.note, req.ip));
});

adminShipmentsRouter.get('/:id/costs', requirePermission('shipments.costs'), async (req, res) => {
  res.json({ costs: await listShipmentCosts(p(req.params.id)) });
});

adminShipmentsRouter.post('/:id/costs', requirePermission('shipments.costs'), async (req, res) => {
  const user = requireUser(req);
  res.status(201).json(await addShipmentCost(user, p(req.params.id), parse(shipmentCostSchema, req.body), req.ip));
});
