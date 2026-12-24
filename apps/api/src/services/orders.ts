import { FieldValue, type Transaction } from 'firebase-admin/firestore';
import {
  canTransition,
  CUSTOMER_CANCELLABLE,
  ORDER_STATUS_LABELS,
  type createOrderSchema,
  type OrderStatus,
  type ProductStatus,
  MANUAL_PRODUCT_MOVES,
  WORKFLOW_STATUSES,
} from '@sora/shared';
import type { z } from 'zod';
import { db } from '../firebase';
import { badRequest, conflict, forbidden, notFound } from '../http';
import type { AuthUser } from '../middleware/auth';
import { writeAudit } from './audit';
import { cancelOpenQuotation } from './quotations';
import { checkManualOperationalMove } from './operations';
import { prepareStockRelease } from './products';

type CreateOrder = z.output<typeof createOrderSchema>;

/** Year-month in Jakarta time, e.g. "2612" for December 2026. */
export function jakartaYYMM(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', year: '2-digit', month: '2-digit' })
    .formatToParts(now)
    .reduce<Record<string, string>>((acc, p) => ((acc[p.type] = p.value), acc), {});
  return `${parts.year}${parts.month}`;
}

/** Allocates the next order number inside a transaction: SJ-YYMM-0001. */
export async function nextOrderNo(tx: Transaction): Promise<string> {
  const yymm = jakartaYYMM();
  const ref = db().collection('counters').doc(`orders_${yymm}`);
  const snap = await tx.get(ref);
  const next = ((snap.data()?.value as number | undefined) ?? 0) + 1;
  tx.set(ref, { value: next, updatedAt: FieldValue.serverTimestamp() });
  return `SJ-${yymm}-${String(next).padStart(4, '0')}`;
}

export async function createOrder(user: AuthUser, input: CreateOrder) {
  for (const item of input.items) {
    for (const p of item.imagePaths) {
      if (!p.startsWith(`requests/${user.uid}/`)) throw badRequest('Foto produk tidak valid');
    }
  }
  const userRef = db().collection('users').doc(user.uid);
  const orderRef = db().collection('orders').doc();

  return db().runTransaction(async (tx) => {
    const profileSnap = await tx.get(userRef);
    if (!profileSnap.exists) throw badRequest('Lengkapi profil (nama dan WhatsApp) sebelum mengirim request');
    const profile = profileSnap.data()!;
    if (profile.status === 'suspended') throw forbidden('Akun Anda sedang dinonaktifkan. Hubungi admin.');

    const orderNo = await nextOrderNo(tx);
    const now = FieldValue.serverTimestamp();

    tx.set(orderRef, {
      orderNo,
      customerId: user.uid,
      customerName: profile.name,
      customerEmail: profile.email,
      customerWhatsapp: profile.whatsapp,
      status: 'new_request' satisfies OrderStatus,
      itemCount: input.items.length,
      customerNotes: input.customerNotes,
      createdAt: now,
      updatedAt: now,
      statusUpdatedAt: now,
    });

    input.items.forEach((item, position) => {
      tx.set(orderRef.collection('items').doc(), {
        ...item,
        position,
        customerId: user.uid,
        priceJpy: null,
        category: '',
        marketplace: guessMarketplace(item.url),
        productStatus: 'waiting_for_purchase',
        createdAt: now,
        updatedAt: now,
      });
    });

    tx.set(orderRef.collection('events').doc(), {
      customerId: user.uid,
      type: 'created',
      from: null,
      to: 'new_request',
      note: '',
      visibleToCustomer: true,
      actorId: user.uid,
      actorRole: user.role,
      actorName: profile.name,
      createdAt: now,
    });

    tx.update(userRef, { orderCount: FieldValue.increment(1), lastOrderAt: now });
    return { id: orderRef.id, orderNo };
  });
}

export function guessMarketplace(url: string): string {
  const host = new URL(url).hostname.replace(/^www\./, '');
  const known: [RegExp, string][] = [
    [/(^|\.)mercari\.com$/, 'Mercari'],
    [/(^|\.)amazon\.co\.jp$/, 'Amazon JP'],
    [/(^|\.)rakuten\.co\.jp$/, 'Rakuten'],
    [/(^|\.)yahoo\.co\.jp$/, 'Yahoo! JP'],
    [/(^|\.)zozo\.jp$/, 'ZOZOTOWN'],
    [/(^|\.)uniqlo\.com$/, 'Uniqlo'],
    [/(^|\.)suruga-ya\.jp$/, 'Suruga-ya'],
    [/(^|\.)fril\.jp$/, 'Rakuma'],
    [/(^|\.)yodobashi\.com$/, 'Yodobashi'],
  ];
  return known.find(([re]) => re.test(host))?.[1] ?? host;
}

export async function changeOrderStatus(
  actor: AuthUser,
  orderId: string,
  to: OrderStatus,
  note: string,
  visibleToCustomer: boolean,
  opts: { asCustomer?: boolean; ip?: string } = {},
) {
  const orderRef = db().collection('orders').doc(orderId);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(orderRef);
    if (!snap.exists) throw notFound('Order tidak ditemukan');
    const order = snap.data()!;
    const from = order.status as OrderStatus;

    if (opts.asCustomer) {
      if (order.customerId !== actor.uid) throw notFound('Order tidak ditemukan');
      const unpaidShopOrder = order.source === 'store' && from === 'awaiting_payment';
      if (to !== 'cancelled' || !(CUSTOMER_CANCELLABLE.includes(from) || unpaidShopOrder)) {
        throw conflict('Order ini tidak bisa dibatalkan sendiri. Hubungi admin lewat WhatsApp.');
      }
    }
    if (from === to) throw conflict(`Order sudah berstatus ${ORDER_STATUS_LABELS[to]}`);
    if (!canTransition(from, to)) {
      throw conflict(`Tidak bisa mengubah status dari ${ORDER_STATUS_LABELS[from]} ke ${ORDER_STATUS_LABELS[to]}`);
    }
    if (!opts.asCustomer) {
      // Quotation and payment statuses are driven by their own workflows so records stay consistent.
      if (WORKFLOW_STATUSES.includes(to)) {
        throw conflict(`Status ${ORDER_STATUS_LABELS[to]} diatur otomatis lewat penawaran/pembayaran, bukan manual`);
      }
      if (from === 'payment_verification') {
        throw conflict('Ada pembayaran yang menunggu verifikasi. Verifikasi atau tolak dulu.');
      }
      const netPaid =
        ((order.paidIdr as number | undefined) ?? 0) + ((order.extraCharge?.paidIdr as number | undefined) ?? 0) - ((order.refundedIdr as number | undefined) ?? 0);
      if (to === 'cancelled' && netPaid > 0) {
        throw conflict('Order ini sudah menerima pembayaran. Proses refund lewat Super Admin, jangan langsung dibatalkan.');
      }
    }
    if (!opts.asCustomer) await checkManualOperationalMove(tx, orderId, order, to);
    const leavesQuote = from === 'quotation_sent' || from === 'awaiting_payment';
    const cancelQuote = leavesQuote ? await cancelOpenQuotation(tx, order) : () => undefined;
    const releaseStock = to === 'cancelled' && from === 'awaiting_payment' ? await prepareStockRelease(tx, order) : null;

    const now = FieldValue.serverTimestamp();
    cancelQuote();
    const released = releaseStock ? releaseStock() : false;
    tx.update(orderRef, {
      status: to,
      statusUpdatedAt: now,
      updatedAt: now,
      ...(to === 'delivered' ? { deliveredAt: now } : {}),
      ...(released ? { stockReleased: true } : {}),
    });
    tx.set(orderRef.collection('events').doc(), {
      customerId: order.customerId,
      type: 'status_changed',
      from,
      to,
      note,
      visibleToCustomer,
      actorId: actor.uid,
      actorRole: actor.role,
      actorName: actor.role === 'customer' ? order.customerName : actor.email,
      createdAt: now,
    });
    if (!opts.asCustomer) {
      writeAudit(
        tx,
        actor,
        { action: 'order.status', targetType: 'order', targetId: orderId, before: { status: from }, after: { status: to }, meta: { note } },
        opts.ip,
      );
    }
    return { id: orderId, from, to };
  });
}

/** Fields that change price or scope; locked once the order has left review. */
const PRICE_FIELDS = ['url', 'quantity', 'priceJpy', 'category', 'size', 'color', 'variation', 'name'] as const;
const EDITABLE_PRICE_STATUSES: OrderStatus[] = ['new_request', 'under_review'];

export async function updateOrderItem(
  actor: AuthUser,
  orderId: string,
  itemId: string,
  patch: Record<string, unknown>,
  ip?: string,
) {
  const orderRef = db().collection('orders').doc(orderId);
  const itemRef = orderRef.collection('items').doc(itemId);
  return db().runTransaction(async (tx) => {
    const [orderSnap, itemSnap] = await Promise.all([tx.get(orderRef), tx.get(itemRef)]);
    if (!orderSnap.exists || !itemSnap.exists) throw notFound('Produk tidak ditemukan');
    const status = orderSnap.data()!.status as OrderStatus;
    const touchesPrice = PRICE_FIELDS.some((f) => f in patch);
    if (touchesPrice && !EDITABLE_PRICE_STATUSES.includes(status)) {
      throw conflict('Detail produk dan harga hanya bisa diubah saat order masih Request Baru atau Sedang Ditinjau');
    }
    const before = itemSnap.data()!;
    if ('productStatus' in patch && patch.productStatus !== before.productStatus) {
      const from = before.productStatus as ProductStatus;
      const to = patch.productStatus as ProductStatus;
      const preQuote = EDITABLE_PRICE_STATUSES.includes(status);
      const ok =
        (MANUAL_PRODUCT_MOVES[from] ?? []).includes(to) ||
        (preQuote && ((from === 'waiting_for_purchase' && to === 'cancelled') || (from === 'cancelled' && to === 'waiting_for_purchase')));
      if (!ok) throw conflict('Status produk ini diubah lewat tombol aksi (catat pembelian, stok habis, terima, inspeksi), supaya biaya, foto, dan saldo ikut tercatat');
    }
    const now = FieldValue.serverTimestamp();
    tx.update(itemRef, { ...patch, updatedAt: now });
    tx.update(orderRef, { updatedAt: now });
    const changed = Object.keys(patch);
    tx.set(orderRef.collection('events').doc(), {
      customerId: orderSnap.data()!.customerId,
      type: 'item_updated',
      from: null,
      to: null,
      note: `Produk #${(before.position as number) + 1} diperbarui: ${changed.join(', ')}`,
      visibleToCustomer: false,
      actorId: actor.uid,
      actorRole: actor.role,
      actorName: actor.email,
      createdAt: now,
    });
    writeAudit(
      tx,
      actor,
      {
        action: 'order.item.update',
        targetType: 'orderItem',
        targetId: `${orderId}/${itemId}`,
        before: Object.fromEntries(changed.map((k) => [k, before[k] ?? null])),
        after: patch,
      },
      ip,
    );
    return { id: itemId };
  });
}

export async function addInternalNote(actor: AuthUser, orderId: string, note: string, visibleToCustomer: boolean) {
  const orderRef = db().collection('orders').doc(orderId);
  const snap = await orderRef.get();
  if (!snap.exists) throw notFound('Order tidak ditemukan');
  const ref = orderRef.collection('events').doc();
  await ref.set({
    customerId: snap.data()!.customerId,
    type: 'note',
    from: null,
    to: null,
    note,
    visibleToCustomer,
    actorId: actor.uid,
    actorRole: actor.role,
    actorName: actor.email,
    createdAt: FieldValue.serverTimestamp(),
  });
  return { id: ref.id };
}
