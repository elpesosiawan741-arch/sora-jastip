/**
 * Shipment batches (Japan → Indonesia), actual cargo costs, customs and local courier.
 * Decision #6 (recommended): every order is packed and weighed on its own; a batch groups those packages.
 */
import { FieldValue, type DocumentData } from 'firebase-admin/firestore';
import type { OrderStatus, shipmentCostSchema } from '@sora/shared';
import type { z } from 'zod';
import { db } from '../firebase';
import { conflict, notFound } from '../http';
import type { AuthUser } from '../middleware/auth';
import { writeAudit } from './audit';
import { jakartaYYMM } from './orders';
import { addEvent } from './operations';
import { docJson } from './serialize';

const MAX_ORDERS = 150;

export async function createShipment(actor: AuthUser, partnerRef: string, note: string, ip?: string) {
  const yymm = jakartaYYMM();
  const counterRef = db().collection('counters').doc(`shipments_${yymm}`);
  const ref = db().collection('shipments').doc();
  return db().runTransaction(async (tx) => {
    const c = await tx.get(counterRef);
    const n = ((c.data()?.value as number | undefined) ?? 0) + 1;
    const code = `SB-${yymm}-${String(n).padStart(2, '0')}`;
    tx.set(counterRef, { value: n, updatedAt: FieldValue.serverTimestamp() });
    tx.set(ref, {
      code,
      status: 'preparing',
      orderIds: [],
      orders: [],
      totalChargeableKg: 0,
      partnerRef,
      note,
      departedAt: null,
      arrivedAt: null,
      customsClearedAt: null,
      createdAt: FieldValue.serverTimestamp(),
      createdBy: actor.uid,
    });
    writeAudit(tx, actor, { action: 'shipment.create', targetType: 'shipment', targetId: ref.id, after: { code, partnerRef } }, ip);
    return { id: ref.id, code };
  });
}

async function loadShipment(tx: FirebaseFirestore.Transaction, id: string) {
  const ref = db().collection('shipments').doc(id);
  const snap = await tx.get(ref);
  if (!snap.exists) throw notFound('Batch tidak ditemukan');
  return { ref, s: snap.data()! };
}

export async function addOrderToShipment(actor: AuthUser, shipmentId: string, orderId: string, ip?: string) {
  return db().runTransaction(async (tx) => {
    const { ref, s } = await loadShipment(tx, shipmentId);
    const orderRef = db().collection('orders').doc(orderId);
    const oSnap = await tx.get(orderRef);
    if (!oSnap.exists) throw notFound('Order tidak ditemukan');
    const order = oSnap.data()!;
    if (s.status !== 'preparing') throw conflict('Batch sudah berangkat');
    if (order.status !== 'ready_for_shipping') throw conflict(`${order.orderNo} belum Siap Dikirim`);
    if (order.shipmentId) throw conflict(`${order.orderNo} sudah masuk batch ${order.shipmentCode}`);
    if ((s.orderIds as string[]).length >= MAX_ORDERS) throw conflict(`Maksimal ${MAX_ORDERS} order per batch`);
    const kg = (order.cargoActual?.chargeableKg as number | undefined) ?? 0;
    tx.update(ref, {
      orderIds: FieldValue.arrayUnion(orderId),
      orders: FieldValue.arrayUnion({ orderId, orderNo: order.orderNo, customerName: order.customerName, chargeableKg: kg, shippingMode: order.shippingMode ?? 'langsung' }),
      totalChargeableKg: Math.round(((s.totalChargeableKg as number) + kg) * 1000) / 1000,
    });
    tx.update(orderRef, { shipmentId, shipmentCode: s.code, updatedAt: FieldValue.serverTimestamp() });
    addEvent(tx, orderRef, order, actor, { type: 'note', note: `Masuk batch ${s.code}`, visible: false });
    writeAudit(tx, actor, { action: 'shipment.add_order', targetType: 'shipment', targetId: shipmentId, meta: { orderId } }, ip);
    return { id: shipmentId, orderCount: (s.orderIds as string[]).length + 1 };
  });
}

export async function removeOrderFromShipment(actor: AuthUser, shipmentId: string, orderId: string, ip?: string) {
  return db().runTransaction(async (tx) => {
    const { ref, s } = await loadShipment(tx, shipmentId);
    if (s.status !== 'preparing') throw conflict('Batch sudah berangkat');
    const entry = (s.orders as DocumentData[]).find((o) => o.orderId === orderId);
    if (!entry) throw notFound('Order tidak ada di batch ini');
    tx.update(ref, {
      orderIds: FieldValue.arrayRemove(orderId),
      orders: FieldValue.arrayRemove(entry),
      totalChargeableKg: Math.round(((s.totalChargeableKg as number) - (entry.chargeableKg as number)) * 1000) / 1000,
    });
    tx.update(db().collection('orders').doc(orderId), { shipmentId: null, shipmentCode: null, updatedAt: FieldValue.serverTimestamp() });
    writeAudit(tx, actor, { action: 'shipment.remove_order', targetType: 'shipment', targetId: shipmentId, meta: { orderId } }, ip);
    return { id: shipmentId };
  });
}

const STEPS: Record<string, { from: string; orderFrom: OrderStatus | null; orderTo: OrderStatus | null; field: string; note: string }> = {
  departed: { from: 'preparing', orderFrom: 'ready_for_shipping', orderTo: 'in_transit_id', field: 'departedAt', note: 'Paket berangkat dari Jepang' },
  arrived_id: { from: 'departed', orderFrom: 'in_transit_id', orderTo: 'arrived_id', field: 'arrivedAt', note: 'Paket tiba di Indonesia' },
  customs_cleared: { from: 'arrived_id', orderFrom: null, orderTo: null, field: 'customsClearedAt', note: 'Paket selesai proses bea cukai' },
};

export async function changeShipmentStatus(actor: AuthUser, shipmentId: string, to: keyof typeof STEPS, note: string, ip?: string) {
  const step = STEPS[to]!;
  return db().runTransaction(async (tx) => {
    const { ref, s } = await loadShipment(tx, shipmentId);
    if (s.status !== step.from) throw conflict('Urutan status batch tidak sesuai');
    const ids = s.orderIds as string[];
    if (ids.length === 0) throw conflict('Batch masih kosong');
    const snaps = await Promise.all(ids.map((id) => tx.get(db().collection('orders').doc(id))));
    for (const o of snaps) {
      if (step.orderFrom && o.data()?.status !== step.orderFrom) throw conflict(`${o.data()?.orderNo ?? o.id} tidak berstatus yang sesuai untuk batch ini`);
    }
    const now = FieldValue.serverTimestamp();
    tx.update(ref, { status: to, [step.field]: now, ...(note ? { note } : {}) });
    for (const o of snaps) {
      const order = o.data()!;
      if (step.orderTo) {
        tx.update(o.ref, { status: step.orderTo, statusUpdatedAt: now, updatedAt: now });
        addEvent(tx, o.ref, order, actor, { type: 'status_changed', from: step.orderFrom, to: step.orderTo, note: step.note, visible: true });
      } else {
        tx.update(o.ref, { updatedAt: now });
        addEvent(tx, o.ref, order, actor, { type: 'shipment_update', note: step.note, visible: true });
      }
    }
    writeAudit(tx, actor, { action: 'shipment.status', targetType: 'shipment', targetId: shipmentId, before: { status: s.status }, after: { status: to }, meta: { note } }, ip);
    return { id: shipmentId, status: to, orders: ids.length };
  });
}

/** Actual internal cost of a batch, allocated to its orders by chargeable kg, each written to the ledger. */
export async function addShipmentCost(actor: AuthUser, shipmentId: string, input: z.output<typeof shipmentCostSchema>, ip?: string) {
  const costRef = db().collection('shipmentCosts').doc();
  return db().runTransaction(async (tx) => {
    const { s } = await loadShipment(tx, shipmentId);
    const orders = s.orders as { orderId: string; orderNo: string; chargeableKg: number }[];
    if (orders.length === 0) throw conflict('Batch masih kosong');
    const totalKg = orders.reduce((a, o) => a + o.chargeableKg, 0);
    let left = input.amountIdr;
    const allocations = orders.map((o, i) => {
      const share = i === orders.length - 1 ? left : Math.round(totalKg > 0 ? (input.amountIdr * o.chargeableKg) / totalKg : input.amountIdr / orders.length);
      left -= share;
      return { orderId: o.orderId, orderNo: o.orderNo, chargeableKg: o.chargeableKg, amountIdr: share };
    });
    const now = FieldValue.serverTimestamp();
    tx.set(costRef, { shipmentId, code: s.code, ...input, allocations, createdAt: now, createdBy: actor.uid });
    for (const a of allocations) {
      tx.set(db().collection('ledger').doc(), {
        type: `${input.kind}_cost`,
        account: 'cargo',
        direction: 'out',
        amountIdr: a.amountIdr,
        orderId: a.orderId,
        orderNo: a.orderNo,
        shipmentId,
        shipmentCostId: costRef.id,
        note: input.invoiceRef ? `Invoice ${input.invoiceRef}` : input.note,
        createdAt: now,
        createdBy: actor.uid,
      });
    }
    writeAudit(tx, actor, { action: 'shipment.cost', targetType: 'shipment', targetId: shipmentId, after: { ...input, allocations } }, ip);
    return { id: costRef.id, allocations };
  });
}

/** Decision #7 (recommended): the local courier is paid by the customer directly; we only record it. */
export async function setCourier(actor: AuthUser, orderId: string, courier: string, trackingNo: string, note: string, ip?: string) {
  return db().runTransaction(async (tx) => {
    const orderRef = db().collection('orders').doc(orderId);
    const snap = await tx.get(orderRef);
    if (!snap.exists) throw notFound('Order tidak ditemukan');
    const order = snap.data()!;
    if (!['arrived_id', 'ready_for_delivery'].includes(order.status)) throw conflict('Kurir lokal diisi setelah paket tiba di Indonesia');
    const now = FieldValue.serverTimestamp();
    const from = order.status as OrderStatus;
    tx.update(orderRef, {
      courier: { courier, trackingNo, at: new Date() },
      status: 'ready_for_delivery',
      ...(from !== 'ready_for_delivery' ? { statusUpdatedAt: now } : {}),
      updatedAt: now,
    });
    addEvent(tx, orderRef, order, actor, {
      type: from === 'ready_for_delivery' ? 'courier_updated' : 'status_changed',
      from: from === 'ready_for_delivery' ? null : from,
      to: from === 'ready_for_delivery' ? null : 'ready_for_delivery',
      note: `Dikirim lewat ${courier}${trackingNo ? `, resi ${trackingNo}` : ''}${note ? `. ${note}` : ''}`,
      visible: true,
    });
    writeAudit(tx, actor, { action: 'order.courier', targetType: 'order', targetId: orderId, after: { courier, trackingNo } }, ip);
    return { id: orderId };
  });
}

export async function listShipments() {
  const snap = await db().collection('shipments').orderBy('createdAt', 'desc').limit(100).get();
  return snap.docs.map((d) => docJson(d));
}

export async function listShipmentCosts(shipmentId: string) {
  const snap = await db().collection('shipmentCosts').where('shipmentId', '==', shipmentId).orderBy('createdAt', 'desc').get();
  return snap.docs.map((d) => docJson(d));
}
