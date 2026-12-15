/**
 * Phase 3 operations: buying in Japan, warehouse receipt, inspection, weighing and the cargo difference.
 * Every write: validate state, write data + order event + audit in one transaction.
 */
import { FieldValue, type DocumentData, type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import {
  cargoCustomerCharge,
  cargoSettlement,
  chargeableWeight,
  ORDER_STATUS_LABELS,
  type CargoSettings,
  type ShippingMode,
  type OrderStatus,
  type ProductStatus,
  type issueResolutionSchema,
  type inspectItemSchema,
  type purchaseInputSchema,
  type receiveItemSchema,
  type weighOrderSchema,
} from '@sora/shared';
import type { z } from 'zod';
import { db } from '../firebase';
import { badRequest, conflict, notFound } from '../http';
import type { AuthUser } from '../middleware/auth';
import { writeAudit } from './audit';
import { getCargo } from './settings';

const PURCHASED_OR_LATER: ProductStatus[] = ['purchased', 'in_transit_to_warehouse', 'received', 'inspection', 'issue_found', 'ready_for_consolidation'];
const RECEIVED_OR_LATER: ProductStatus[] = ['received', 'inspection', 'issue_found', 'ready_for_consolidation'];

export interface ItemRow {
  id: string;
  ref: DocumentReference;
  data: DocumentData;
}

export async function readOrderAndItems(tx: Transaction, orderId: string) {
  const orderRef = db().collection('orders').doc(orderId);
  const [orderSnap, itemsSnap] = await Promise.all([tx.get(orderRef), tx.get(orderRef.collection('items').orderBy('position'))]);
  if (!orderSnap.exists) throw notFound('Order tidak ditemukan');
  const items: ItemRow[] = itemsSnap.docs.map((d) => ({ id: d.id, ref: d.ref, data: d.data() }));
  return { orderRef, order: orderSnap.data()!, items };
}

function findItem(items: ItemRow[], itemId: string): ItemRow {
  const it = items.find((i) => i.id === itemId);
  if (!it) throw notFound('Produk tidak ditemukan');
  return it;
}

/** Item statuses after applying `patch` to one item, ignoring cancelled items. */
function activeStatuses(items: ItemRow[], itemId: string, next: ProductStatus): ProductStatus[] {
  return items
    .map((i) => (i.id === itemId ? next : (i.data.productStatus as ProductStatus)))
    .filter((s) => s !== 'cancelled');
}

export function allItemsIn(statuses: ProductStatus[], allowed: ProductStatus[]) {
  return statuses.length > 0 && statuses.every((s) => allowed.includes(s));
}

function itemLabel(item: ItemRow) {
  return `Produk #${(item.data.position as number) + 1}${item.data.name ? ` (${item.data.name})` : ''}`;
}

interface EventInput {
  type: string;
  note: string;
  visible: boolean;
  from?: OrderStatus | null;
  to?: OrderStatus | null;
}

export function addEvent(tx: Transaction, orderRef: DocumentReference, order: DocumentData, actor: AuthUser, e: EventInput) {
  tx.set(orderRef.collection('events').doc(), {
    customerId: order.customerId,
    type: e.type,
    from: e.from ?? null,
    to: e.to ?? null,
    note: e.note,
    visibleToCustomer: e.visible,
    actorId: actor.uid,
    actorRole: actor.role,
    actorName: actor.role === 'customer' ? order.customerName : actor.email,
    createdAt: FieldValue.serverTimestamp(),
  });
}

/** Moves the order to `to` as a side effect of item work, with a visible event. */
function autoStatus(tx: Transaction, orderRef: DocumentReference, order: DocumentData, actor: AuthUser, to: OrderStatus, note: string) {
  const from = order.status as OrderStatus;
  if (from === to) return;
  const now = FieldValue.serverTimestamp();
  tx.update(orderRef, { status: to, statusUpdatedAt: now, updatedAt: now });
  addEvent(tx, orderRef, order, actor, { type: 'status_changed', from, to, note, visible: true });
  order.status = to;
}

async function lineTotalFor(tx: Transaction, order: DocumentData, itemId: string): Promise<number> {
  if (!order.currentQuotationId) return 0;
  const q = await tx.get(db().collection('quotations').doc(order.currentQuotationId as string));
  const line = (q.data()?.lines as { itemId: string; lineTotalIdr: number }[] | undefined)?.find((l) => l.itemId === itemId);
  return line?.lineTotalIdr ?? 0;
}

// ---------- Purchasing ----------

const BUYING: OrderStatus[] = ['payment_confirmed', 'purchasing', 'purchased'];

export async function purchaseItem(actor: AuthUser, orderId: string, itemId: string, input: z.output<typeof purchaseInputSchema>, ip?: string) {
  if (input.receiptPath && !input.receiptPath.startsWith(`receipts/${orderId}/`)) throw badRequest('Struk tidak valid');
  const purchaseRef = db().collection('purchases').doc();
  return db().runTransaction(async (tx) => {
    const { orderRef, order, items } = await readOrderAndItems(tx, orderId);
    if (!BUYING.includes(order.status)) throw conflict('Produk hanya bisa dibeli setelah pembayaran dikonfirmasi');
    const item = findItem(items, itemId);
    if (!['waiting_for_purchase', 'purchasing'].includes(item.data.productStatus)) throw conflict(`${itemLabel(item)} sudah diproses`);

    const totalJpy = input.unitPriceJpy * input.quantity + input.domesticShippingJpy + input.taxJpy;
    const costIdr = Math.ceil(totalJpy * input.rate);
    const now = FieldValue.serverTimestamp();
    tx.set(purchaseRef, {
      orderId,
      orderNo: order.orderNo,
      itemId,
      ...input,
      purchasedAt: new Date(input.purchasedAt),
      totalJpy,
      costIdr,
      quotedPriceJpy: item.data.priceJpy ?? null,
      createdAt: now,
      createdBy: actor.uid,
    });
    tx.set(db().collection('ledger').doc(), {
      type: 'purchase_cost',
      account: 'purchases',
      direction: 'out',
      amountIdr: costIdr,
      amountJpy: totalJpy,
      rate: input.rate,
      orderId,
      orderNo: order.orderNo,
      itemId,
      purchaseId: purchaseRef.id,
      note: input.note,
      createdAt: now,
      createdBy: actor.uid,
    });
    tx.update(item.ref, { productStatus: 'purchased', purchaseId: purchaseRef.id, purchasedAt: new Date(input.purchasedAt), updatedAt: now });
    addEvent(tx, orderRef, order, actor, { type: 'item_purchased', note: `${itemLabel(item)} sudah dibeli`, visible: true });

    const statuses = activeStatuses(items, itemId, 'purchased');
    if (allItemsIn(statuses, PURCHASED_OR_LATER)) autoStatus(tx, orderRef, order, actor, 'purchased', 'Semua produk sudah dibeli');
    else autoStatus(tx, orderRef, order, actor, 'purchasing', 'Produk sedang dibeli');
    tx.update(orderRef, { updatedAt: now });

    writeAudit(
      tx,
      actor,
      { action: 'purchase.create', targetType: 'purchase', targetId: purchaseRef.id, after: { orderId, itemId, totalJpy, rate: input.rate, costIdr } },
      ip,
    );
    return { id: purchaseRef.id, costIdr, orderStatus: order.status as OrderStatus };
  });
}

/** Decision #12 (recommended): out of stock refunds that product in full. Credit is paid out in Phase 4. */
export async function markOutOfStock(actor: AuthUser, orderId: string, itemId: string, note: string, ip?: string) {
  return db().runTransaction(async (tx) => {
    const { orderRef, order, items } = await readOrderAndItems(tx, orderId);
    if (!BUYING.includes(order.status)) throw conflict('Status order tidak sesuai');
    const item = findItem(items, itemId);
    if (!['waiting_for_purchase', 'purchasing'].includes(item.data.productStatus)) throw conflict(`${itemLabel(item)} sudah dibeli`);
    const credit = await lineTotalFor(tx, order, itemId);
    const now = FieldValue.serverTimestamp();
    tx.update(item.ref, { productStatus: 'cancelled', cancelReason: `Stok habis${note ? `: ${note}` : ''}`, updatedAt: now });
    tx.update(orderRef, { creditIdr: FieldValue.increment(credit), updatedAt: now });
    addEvent(tx, orderRef, order, actor, {
      type: 'item_cancelled',
      note: `${itemLabel(item)} stok habis. Dana produk ini (Rp${credit.toLocaleString('id-ID')}) akan dikembalikan.`,
      visible: true,
    });
    const statuses = activeStatuses(items, itemId, 'cancelled');
    if (statuses.length && allItemsIn(statuses, PURCHASED_OR_LATER)) autoStatus(tx, orderRef, order, actor, 'purchased', 'Semua produk sudah dibeli');
    writeAudit(tx, actor, { action: 'item.out_of_stock', targetType: 'orderItem', targetId: `${orderId}/${itemId}`, meta: { note, creditIdr: credit } }, ip);
    return { id: itemId, creditIdr: credit };
  });
}

// ---------- Warehouse ----------

const AT_WAREHOUSE: OrderStatus[] = ['purchasing', 'purchased', 'arrived_jp_warehouse', 'inspection'];

function checkPhotoPaths(orderId: string, paths: string[]) {
  for (const p of paths) {
    if (!p.startsWith(`warehouse/${orderId}/`) && !p.startsWith(`warehouse-internal/${orderId}/`)) throw badRequest('Foto gudang tidak valid');
  }
}
const visiblePhotos = (orderId: string, paths: string[]) => paths.filter((p) => p.startsWith(`warehouse/${orderId}/`));

export async function receiveItem(actor: AuthUser, orderId: string, itemId: string, input: z.output<typeof receiveItemSchema>, ip?: string) {
  checkPhotoPaths(orderId, input.photoPaths);
  return db().runTransaction(async (tx) => {
    const { orderRef, order, items } = await readOrderAndItems(tx, orderId);
    if (!AT_WAREHOUSE.includes(order.status)) throw conflict('Status order tidak sesuai untuk penerimaan gudang');
    const item = findItem(items, itemId);
    if (!['purchased', 'in_transit_to_warehouse'].includes(item.data.productStatus)) throw conflict(`${itemLabel(item)} belum dibeli atau sudah diterima`);
    const now = FieldValue.serverTimestamp();
    tx.set(db().collection('warehouseReceipts').doc(), {
      orderId,
      itemId,
      kind: 'receive',
      photoPaths: input.photoPaths,
      note: input.note,
      createdAt: now,
      createdBy: actor.uid,
    });
    tx.update(item.ref, {
      productStatus: 'received',
      receivedAt: now,
      photoPaths: FieldValue.arrayUnion(...visiblePhotos(orderId, input.photoPaths)),
      updatedAt: now,
    });
    addEvent(tx, orderRef, order, actor, { type: 'item_received', note: `${itemLabel(item)} tiba di gudang Jepang`, visible: true });
    const statuses = activeStatuses(items, itemId, 'received');
    if (allItemsIn(statuses, RECEIVED_OR_LATER) && ['purchasing', 'purchased'].includes(order.status)) {
      autoStatus(tx, orderRef, order, actor, 'arrived_jp_warehouse', 'Semua produk sudah tiba di gudang Jepang');
    }
    writeAudit(tx, actor, { action: 'item.receive', targetType: 'orderItem', targetId: `${orderId}/${itemId}`, meta: { photos: input.photoPaths.length } }, ip);
    return { id: itemId, orderStatus: order.status as OrderStatus };
  });
}

export async function inspectItem(actor: AuthUser, orderId: string, itemId: string, input: z.output<typeof inspectItemSchema>, ip?: string) {
  checkPhotoPaths(orderId, input.photoPaths);
  return db().runTransaction(async (tx) => {
    const { orderRef, order, items } = await readOrderAndItems(tx, orderId);
    if (!['arrived_jp_warehouse', 'inspection', 'purchased', 'purchasing'].includes(order.status)) throw conflict('Status order tidak sesuai untuk inspeksi');
    const item = findItem(items, itemId);
    if (!['received', 'inspection', 'issue_found', 'ready_for_consolidation'].includes(item.data.productStatus)) {
      throw conflict(`${itemLabel(item)} belum diterima gudang`);
    }
    if (item.data.issueResolution) throw conflict('Keputusan untuk produk ini sudah dicatat');
    const now = FieldValue.serverTimestamp();
    const next: ProductStatus = input.result === 'ok' ? 'ready_for_consolidation' : 'issue_found';
    tx.set(db().collection('warehouseReceipts').doc(), {
      orderId,
      itemId,
      kind: 'inspection',
      result: input.result,
      photoPaths: input.photoPaths,
      note: input.note,
      createdAt: now,
      createdBy: actor.uid,
    });
    tx.update(item.ref, {
      productStatus: next,
      inspection: { result: input.result, note: input.note, at: new Date() },
      ...(input.photoPaths.length ? { photoPaths: FieldValue.arrayUnion(...visiblePhotos(orderId, input.photoPaths)) } : {}),
      updatedAt: now,
    });
    addEvent(tx, orderRef, order, actor, {
      type: input.result === 'ok' ? 'item_inspected' : 'item_issue',
      note:
        input.result === 'ok'
          ? `${itemLabel(item)} lolos inspeksi`
          : `Ada masalah pada ${itemLabel(item)}: ${input.note}. Admin akan menghubungi Anda lewat WhatsApp.`,
      visible: true,
    });
    if (order.status === 'arrived_jp_warehouse') autoStatus(tx, orderRef, order, actor, 'inspection', 'Produk sedang diinspeksi');
    writeAudit(tx, actor, { action: 'item.inspect', targetType: 'orderItem', targetId: `${orderId}/${itemId}`, after: { result: input.result }, meta: { note: input.note } }, ip);
    return { id: itemId, productStatus: next };
  });
}

/** Decision #13 (recommended): customer chooses via WhatsApp, admin records the choice here. */
export async function resolveIssue(actor: AuthUser, orderId: string, itemId: string, input: z.output<typeof issueResolutionSchema>, ip?: string) {
  return db().runTransaction(async (tx) => {
    const { orderRef, order, items } = await readOrderAndItems(tx, orderId);
    const item = findItem(items, itemId);
    if (item.data.productStatus !== 'issue_found') throw conflict('Produk ini tidak sedang bermasalah');
    const cancel = input.decision !== 'ship_as_is';
    const credit = cancel ? await lineTotalFor(tx, order, itemId) : 0;
    const now = FieldValue.serverTimestamp();
    tx.update(item.ref, {
      productStatus: cancel ? 'cancelled' : 'ready_for_consolidation',
      issueResolution: { decision: input.decision, note: input.note, at: new Date() },
      ...(cancel ? { cancelReason: input.decision === 'return_to_store' ? 'Diretur ke toko' : 'Refund karena bermasalah' } : {}),
      updatedAt: now,
    });
    if (credit) tx.update(orderRef, { creditIdr: FieldValue.increment(credit), updatedAt: now });
    const label = { ship_as_is: 'dikirim apa adanya', return_to_store: 'diretur ke toko', refund: 'direfund' }[input.decision];
    addEvent(tx, orderRef, order, actor, {
      type: 'item_issue_resolved',
      note: `${itemLabel(item)} ${label}${credit ? `. Dana Rp${credit.toLocaleString('id-ID')} akan dikembalikan` : ''}${input.note ? `. ${input.note}` : ''}`,
      visible: true,
    });
    writeAudit(tx, actor, { action: 'item.issue_resolve', targetType: 'orderItem', targetId: `${orderId}/${itemId}`, after: input, meta: { creditIdr: credit } }, ip);
    return { id: itemId, creditIdr: credit };
  });
}

// ---------- Weighing and cargo difference ----------

export async function weighOrder(actor: AuthUser, orderId: string, input: z.output<typeof weighOrderSchema>, ip?: string) {
  checkPhotoPaths(orderId, input.photoPaths);
  const current = await getCargo();
  return db().runTransaction(async (tx) => {
    const { orderRef, order, items } = await readOrderAndItems(tx, orderId);
    if (!['arrived_jp_warehouse', 'inspection'].includes(order.status)) throw conflict('Order hanya bisa ditimbang saat di gudang Jepang');
    const statuses = items.map((i) => i.data.productStatus as ProductStatus).filter((s) => s !== 'cancelled');
    if (!allItemsIn(statuses, ['ready_for_consolidation'])) throw conflict('Semua produk harus lolos inspeksi (atau diputuskan) sebelum ditimbang');
    const prevCharge = order.extraCharge as DocumentData | null | undefined;
    if (prevCharge && ['payment_verification', 'paid'].includes(prevCharge.status)) {
      throw conflict('Tagihan selisih kargo sudah dibayar. Hubungi Super Admin untuk koreksi.');
    }
    const qId = order.currentQuotationId as string | undefined;
    const [qSnap, internalSnap] = qId
      ? await Promise.all([tx.get(db().collection('quotations').doc(qId)), tx.get(db().collection('quotationInternals').doc(qId))])
      : [null, null];
    // The tariff and rounding rules the customer accepted stay in force.
    const snap = (internalSnap?.data()?.cargoSnapshot as CargoSettings | undefined) ?? current.value;
    const rules: CargoSettings = { ...current.value, ...snap };
    // Hemat parcels are repacked: charged on scale weight (packing included), no volumetric weight.
    const mode = (order.shippingMode as ShippingMode | undefined) ?? 'langsung';
    const w = chargeableWeight(input.weightKg, mode === 'hemat' ? null : input.dimensions, rules, mode);
    const amountIdr = cargoCustomerCharge(w.chargeableKg, rules);
    const quotedIdr = (qSnap?.data()?.cargo?.amountIdr as number | undefined) ?? 0;
    const s = cargoSettlement(quotedIdr, amountIdr, rules);

    const prevCredit = order.cargoActual?.outcome === 'credit' ? Math.max(0, -(order.cargoActual.differenceIdr as number)) : 0;
    const newCredit = s.outcome === 'credit' ? s.amountIdr : 0;
    const now = FieldValue.serverTimestamp();
    const cargoActual = {
      weightKg: input.weightKg,
      dimensions: input.dimensions,
      volumetricKg: w.volumetricKg,
      chargeableKg: w.chargeableKg,
      amountIdr,
      quotedIdr,
      differenceIdr: s.differenceIdr,
      differencePercent: s.differencePercent,
      outcome: s.outcome,
      photoPaths: visiblePhotos(orderId, input.photoPaths),
      weighedAt: new Date(),
    };
    const extraCharge =
      s.outcome === 'extra_charge'
        ? {
            id: db().collection('_').doc().id,
            kind: 'cargo_difference',
            amountIdr: s.amountIdr,
            paidIdr: 0,
            status: 'pending_approval',
            reason: `Berat aktual ${w.chargeableKg} kg (estimasi ${qSnap?.data()?.cargo?.chargeableKg ?? 0} kg)`,
            createdAt: new Date(),
            decidedAt: null,
            note: '',
          }
        : null;
    tx.update(orderRef, {
      cargoActual,
      extraCharge,
      creditIdr: FieldValue.increment(newCredit - prevCredit),
      updatedAt: now,
    });
    tx.set(db().collection('warehouseReceipts').doc(), {
      orderId,
      itemId: null,
      kind: 'weigh',
      ...cargoActual,
      photoPaths: input.photoPaths,
      note: input.note,
      createdAt: now,
      createdBy: actor.uid,
    });
    const fmt = (n: number) => `Rp${n.toLocaleString('id-ID')}`;
    const msg =
      s.outcome === 'extra_charge'
        ? `Paket ditimbang: ${w.chargeableKg} kg tertagih. Ongkir kargo ${fmt(amountIdr)}, lebih ${fmt(s.amountIdr)} dari estimasi. Mohon setujui tagihan tambahan sebelum dikirim.`
        : s.outcome === 'credit'
          ? `Paket ditimbang: ${w.chargeableKg} kg tertagih. Ongkir kargo ${fmt(amountIdr)}, lebih murah ${fmt(s.amountIdr)} dari estimasi. Selisihnya dicatat sebagai saldo pengembalian.`
          : `Paket ditimbang: ${w.chargeableKg} kg tertagih, sesuai estimasi.`;
    addEvent(tx, orderRef, order, actor, { type: 'order_weighed', note: msg, visible: true });
    writeAudit(tx, actor, { action: 'order.weigh', targetType: 'order', targetId: orderId, after: cargoActual, meta: { extraChargeIdr: extraCharge?.amountIdr ?? 0, creditIdr: newCredit } }, ip);
    return { ...cargoActual, weighedAt: undefined, extraCharge };
  });
}

export async function decideExtraCharge(actor: AuthUser, orderId: string, decision: 'accept' | 'reject', reason: string) {
  return db().runTransaction(async (tx) => {
    const orderRef = db().collection('orders').doc(orderId);
    const snap = await tx.get(orderRef);
    if (!snap.exists || snap.data()!.customerId !== actor.uid) throw notFound('Order tidak ditemukan');
    const order = snap.data()!;
    const charge = order.extraCharge as DocumentData | null;
    if (!charge || charge.status !== 'pending_approval') throw conflict('Tidak ada tagihan tambahan yang menunggu persetujuan');
    const status = decision === 'accept' ? 'awaiting_payment' : 'rejected';
    tx.update(orderRef, {
      'extraCharge.status': status,
      'extraCharge.decidedAt': new Date(),
      'extraCharge.note': reason,
      updatedAt: FieldValue.serverTimestamp(),
    });
    addEvent(tx, orderRef, order, actor, {
      type: decision === 'accept' ? 'extra_charge_accepted' : 'extra_charge_rejected',
      note: decision === 'accept' ? 'Pelanggan menyetujui tagihan tambahan kargo' : `Pelanggan menolak tagihan tambahan kargo${reason ? `: ${reason}` : ''}`,
      visible: true,
    });
    return { status };
  });
}

export async function waiveExtraCharge(actor: AuthUser, orderId: string, reason: string, ip?: string) {
  return db().runTransaction(async (tx) => {
    const orderRef = db().collection('orders').doc(orderId);
    const snap = await tx.get(orderRef);
    if (!snap.exists) throw notFound('Order tidak ditemukan');
    const order = snap.data()!;
    const charge = order.extraCharge as DocumentData | null;
    if (!charge || !['pending_approval', 'awaiting_payment', 'rejected'].includes(charge.status)) throw conflict('Tidak ada tagihan tambahan yang bisa dihapus');
    if ((charge.paidIdr as number) > 0) throw conflict('Sebagian tagihan sudah dibayar');
    tx.update(orderRef, { 'extraCharge.status': 'waived', 'extraCharge.decidedAt': new Date(), updatedAt: FieldValue.serverTimestamp() });
    addEvent(tx, orderRef, order, actor, { type: 'extra_charge_waived', note: 'Tagihan tambahan kargo dihapuskan', visible: true });
    addEvent(tx, orderRef, order, actor, { type: 'note', note: `Alasan penghapusan tagihan: ${reason}`, visible: false });
    writeAudit(tx, actor, { action: 'extra_charge.waive', targetType: 'order', targetId: orderId, before: charge, meta: { reason } }, ip);
    return { status: 'waived' };
  });
}

/** Guards for manual moves into operational statuses. Called from changeOrderStatus (reads only). */
export async function checkManualOperationalMove(tx: Transaction, orderId: string, order: DocumentData, to: OrderStatus) {
  if (!['purchased', 'arrived_jp_warehouse', 'inspection', 'ready_for_shipping'].includes(to)) return;
  const itemsSnap = await tx.get(db().collection('orders').doc(orderId).collection('items'));
  const statuses = itemsSnap.docs.map((d) => d.data().productStatus as ProductStatus).filter((s) => s !== 'cancelled');
  const fail = (msg: string) => {
    throw conflict(`Belum bisa pindah ke ${ORDER_STATUS_LABELS[to]}: ${msg}`);
  };
  if (to === 'purchased' && !allItemsIn(statuses, PURCHASED_OR_LATER)) fail('masih ada produk yang belum dicatat pembeliannya');
  if ((to === 'arrived_jp_warehouse' || to === 'inspection') && !allItemsIn(statuses, RECEIVED_OR_LATER)) fail('masih ada produk yang belum diterima gudang');
  if (to === 'ready_for_shipping') {
    if (!allItemsIn(statuses, ['ready_for_consolidation'])) fail('semua produk harus lolos inspeksi atau sudah diputuskan');
    if (!order.cargoActual) fail('paket belum ditimbang');
    const c = order.extraCharge as DocumentData | null | undefined;
    if (c && !['paid', 'waived'].includes(c.status)) fail('tagihan tambahan kargo belum lunas');
  }
}
