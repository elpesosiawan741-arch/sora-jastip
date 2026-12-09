import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import type { OrderStatus, paymentSubmitSchema } from '@sora/shared';
import type { z } from 'zod';
import { db } from '../firebase';
import { badRequest, conflict, notFound } from '../http';
import type { AuthUser } from '../middleware/auth';
import { writeAudit } from './audit';
import { docJson } from './serialize';

type PaymentSubmit = z.output<typeof paymentSubmitSchema>;

/** Customer reports a transfer with a proof image. Never verified automatically. */
export async function submitPayment(actor: AuthUser, orderId: string, input: PaymentSubmit) {
  if (!input.proofPath.startsWith(`payments/${actor.uid}/`)) throw badRequest('Bukti bayar tidak valid');
  const paidAt = new Date(input.paidAt);
  if (paidAt.getTime() > Date.now() + 10 * 60_000) throw badRequest('Tanggal bayar tidak boleh di masa depan');

  const orderRef = db().collection('orders').doc(orderId);
  const qRef = db().collection('quotations').doc(input.quotationId);
  const payRef = db().collection('payments').doc();

  return db().runTransaction(async (tx) => {
    const [orderSnap, qSnap] = await Promise.all([tx.get(orderRef), tx.get(qRef)]);
    if (!orderSnap.exists || orderSnap.data()!.customerId !== actor.uid) throw notFound('Order tidak ditemukan');
    const order = orderSnap.data()!;
    if (order.status !== 'awaiting_payment') throw conflict('Order ini sedang tidak menunggu pembayaran');
    if (!qSnap.exists || order.currentQuotationId !== input.quotationId || qSnap.data()!.status !== 'accepted') {
      throw conflict('Penawaran tidak berlaku untuk pembayaran');
    }
    const quote = qSnap.data()!;
    const method = (quote.paymentMethods as { id: string; label: string; type: string }[]).find((m) => m.id === input.methodId);
    if (!method) throw badRequest('Metode pembayaran tidak dikenal');

    const now = FieldValue.serverTimestamp();
    tx.set(payRef, {
      orderId,
      orderNo: order.orderNo,
      customerId: actor.uid,
      customerName: order.customerName,
      quotationId: input.quotationId,
      methodId: method.id,
      methodLabel: method.label,
      amountIdr: input.amountIdr,
      expectedIdr: Math.max(0, (order.dueNowIdr as number) - ((order.paidIdr as number | undefined) ?? 0)),
      paidAt: Timestamp.fromDate(paidAt),
      proofPath: input.proofPath,
      senderName: input.senderName,
      note: input.note,
      status: 'submitted',
      receivedAmountIdr: null,
      reviewNote: '',
      reviewedBy: null,
      reviewedAt: null,
      createdAt: now,
    });
    tx.update(orderRef, { status: 'payment_verification' satisfies OrderStatus, statusUpdatedAt: now, updatedAt: now });
    tx.set(orderRef.collection('events').doc(), {
      customerId: actor.uid,
      type: 'payment_submitted',
      from: 'awaiting_payment',
      to: 'payment_verification',
      note: 'Bukti pembayaran dikirim, menunggu verifikasi admin',
      visibleToCustomer: true,
      actorId: actor.uid,
      actorRole: actor.role,
      actorName: order.customerName,
      createdAt: now,
    });
    return { id: payRef.id };
  });
}

async function loadForReview(tx: FirebaseFirestore.Transaction, paymentId: string) {
  const payRef = db().collection('payments').doc(paymentId);
  const paySnap = await tx.get(payRef);
  if (!paySnap.exists) throw notFound('Pembayaran tidak ditemukan');
  const payment = paySnap.data()!;
  if (payment.status !== 'submitted') throw conflict('Pembayaran ini sudah diproses');
  const orderRef = db().collection('orders').doc(payment.orderId as string);
  const orderSnap = await tx.get(orderRef);
  if (!orderSnap.exists) throw notFound('Order tidak ditemukan');
  const order = orderSnap.data()!;
  if (order.status !== 'payment_verification') throw conflict('Order tidak dalam status Verifikasi Pembayaran');
  return { payRef, payment, orderRef, order };
}

/**
 * Finance confirms money actually arrived. Appends a ledger entry (never edited or deleted)
 * and moves the order on only when the amount due now is covered.
 */
export async function verifyPayment(actor: AuthUser, paymentId: string, receivedAmountIdr: number, note: string, ip?: string) {
  return db().runTransaction(async (tx) => {
    const { payRef, payment, orderRef, order } = await loadForReview(tx, paymentId);
    const now = FieldValue.serverTimestamp();
    const paidBefore = (order.paidIdr as number | undefined) ?? 0;
    const paidIdr = paidBefore + receivedAmountIdr;
    const dueNow = order.dueNowIdr as number;
    const covered = paidIdr >= dueNow;
    const to: OrderStatus = covered ? 'payment_confirmed' : 'awaiting_payment';

    tx.update(payRef, { status: 'verified', receivedAmountIdr, reviewNote: note, reviewedBy: actor.uid, reviewedAt: now });
    tx.set(db().collection('ledger').doc(), {
      type: 'customer_payment',
      account: 'customer_advance',
      direction: 'in',
      amountIdr: receivedAmountIdr,
      orderId: payment.orderId,
      orderNo: payment.orderNo,
      customerId: payment.customerId,
      paymentId,
      quotationId: payment.quotationId,
      methodId: payment.methodId,
      note,
      createdAt: now,
      createdBy: actor.uid,
    });
    tx.update(orderRef, {
      paidIdr,
      overpaidIdr: Math.max(0, paidIdr - dueNow),
      status: to,
      statusUpdatedAt: now,
      updatedAt: now,
    });
    const remaining = dueNow - paidIdr;
    tx.set(orderRef.collection('events').doc(), {
      customerId: order.customerId,
      type: 'payment_verified',
      from: 'payment_verification',
      to,
      note: covered
        ? 'Pembayaran diterima dan terverifikasi'
        : `Pembayaran Rp${receivedAmountIdr.toLocaleString('id-ID')} diterima. Sisa yang perlu dibayar Rp${remaining.toLocaleString('id-ID')}`,
      visibleToCustomer: true,
      actorId: actor.uid,
      actorRole: actor.role,
      actorName: actor.email,
      createdAt: now,
    });
    writeAudit(
      tx,
      actor,
      {
        action: 'payment.verify',
        targetType: 'payment',
        targetId: paymentId,
        before: { status: 'submitted', paidIdr: paidBefore },
        after: { status: 'verified', receivedAmountIdr, paidIdr, orderStatus: to },
        meta: { reportedAmountIdr: payment.amountIdr, note },
      },
      ip,
    );
    return { id: paymentId, orderStatus: to, paidIdr, remainingIdr: Math.max(0, remaining) };
  });
}

export async function rejectPayment(actor: AuthUser, paymentId: string, reason: string, ip?: string) {
  return db().runTransaction(async (tx) => {
    const { payRef, orderRef, order } = await loadForReview(tx, paymentId);
    const now = FieldValue.serverTimestamp();
    tx.update(payRef, { status: 'rejected', reviewNote: reason, reviewedBy: actor.uid, reviewedAt: now });
    tx.update(orderRef, { status: 'awaiting_payment', statusUpdatedAt: now, updatedAt: now });
    tx.set(orderRef.collection('events').doc(), {
      customerId: order.customerId,
      type: 'payment_rejected',
      from: 'payment_verification',
      to: 'awaiting_payment',
      note: `Pembayaran belum bisa diverifikasi: ${reason}`,
      visibleToCustomer: true,
      actorId: actor.uid,
      actorRole: actor.role,
      actorName: actor.email,
      createdAt: now,
    });
    writeAudit(tx, actor, { action: 'payment.reject', targetType: 'payment', targetId: paymentId, after: { status: 'rejected' }, meta: { reason } }, ip);
    return { id: paymentId, orderStatus: 'awaiting_payment' as OrderStatus };
  });
}

export async function listPayments(status: string | undefined, limit = 100) {
  let q: FirebaseFirestore.Query = db().collection('payments');
  if (status) q = q.where('status', '==', status);
  const snap = await q.orderBy('createdAt', 'desc').limit(limit).get();
  return snap.docs.map((d) => docJson(d));
}
