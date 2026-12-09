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
    const extra = input.purpose === 'extra_charge';
    const charge = order.extraCharge as FirebaseFirestore.DocumentData | null | undefined;
    if (extra) {
      if (!charge || charge.status !== 'awaiting_payment') throw conflict('Tidak ada tagihan tambahan yang menunggu pembayaran');
    } else if (order.status !== 'awaiting_payment') {
      throw conflict('Order ini sedang tidak menunggu pembayaran');
    }
    if (!qSnap.exists || order.currentQuotationId !== input.quotationId || qSnap.data()!.status !== 'accepted') {
      throw conflict('Penawaran tidak berlaku untuk pembayaran');
    }
    const quote = qSnap.data()!;
    const method = (quote.paymentMethods as { id: string; label: string; type: string }[]).find((m) => m.id === input.methodId);
    if (!method) throw badRequest('Metode pembayaran tidak dikenal');

    const now = FieldValue.serverTimestamp();
    tx.set(payRef, {
      purpose: input.purpose,
      extraChargeId: extra ? charge!.id : null,
      orderId,
      orderNo: order.orderNo,
      customerId: actor.uid,
      customerName: order.customerName,
      quotationId: input.quotationId,
      methodId: method.id,
      methodLabel: method.label,
      amountIdr: input.amountIdr,
      expectedIdr: extra
        ? Math.max(0, (charge!.amountIdr as number) - ((charge!.paidIdr as number) ?? 0))
        : Math.max(0, (order.dueNowIdr as number) - ((order.paidIdr as number | undefined) ?? 0)),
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
    if (extra) {
      tx.update(orderRef, { 'extraCharge.status': 'payment_verification', updatedAt: now });
    } else {
      tx.update(orderRef, { status: 'payment_verification' satisfies OrderStatus, statusUpdatedAt: now, updatedAt: now });
    }
    tx.set(orderRef.collection('events').doc(), {
      customerId: actor.uid,
      type: 'payment_submitted',
      from: extra ? null : 'awaiting_payment',
      to: extra ? null : 'payment_verification',
      note: extra ? 'Bukti pembayaran tagihan tambahan dikirim, menunggu verifikasi' : 'Bukti pembayaran dikirim, menunggu verifikasi admin',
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
  const extra = payment.purpose === 'extra_charge';
  if (extra) {
    if (order.extraCharge?.id !== payment.extraChargeId || order.extraCharge?.status !== 'payment_verification') {
      throw conflict('Tagihan tambahan tidak dalam status verifikasi');
    }
  } else if (order.status !== 'payment_verification') {
    throw conflict('Order tidak dalam status Verifikasi Pembayaran');
  }
  return { payRef, payment, orderRef, order, extra };
}

/**
 * Finance confirms money actually arrived. Appends a ledger entry (never edited or deleted)
 * and moves the order on only when the amount due now is covered.
 */
export async function verifyPayment(actor: AuthUser, paymentId: string, receivedAmountIdr: number, note: string, ip?: string) {
  return db().runTransaction(async (tx) => {
    const { payRef, payment, orderRef, order, extra } = await loadForReview(tx, paymentId);
    const now = FieldValue.serverTimestamp();
    if (extra) return verifyExtra(tx, actor, { payRef, payment, orderRef, order, paymentId, receivedAmountIdr, note, ip });
    const paidBefore = (order.paidIdr as number | undefined) ?? 0;
    const paidIdr = paidBefore + receivedAmountIdr;
    const dueNow = order.dueNowIdr as number;
    const covered = paidIdr >= dueNow;
    const to: OrderStatus = covered ? 'payment_confirmed' : 'awaiting_payment';

    tx.update(payRef, { status: 'verified', receivedAmountIdr, reviewNote: note, reviewedBy: actor.uid, reviewedAt: now });
    tx.set(db().collection('ledger').doc(), {
      type: 'customer_payment',
      purpose: 'order',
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

function verifyExtra(
  tx: FirebaseFirestore.Transaction,
  actor: AuthUser,
  a: {
    payRef: FirebaseFirestore.DocumentReference;
    payment: FirebaseFirestore.DocumentData;
    orderRef: FirebaseFirestore.DocumentReference;
    order: FirebaseFirestore.DocumentData;
    paymentId: string;
    receivedAmountIdr: number;
    note: string;
    ip?: string;
  },
) {
  const now = FieldValue.serverTimestamp();
  const charge = a.order.extraCharge as FirebaseFirestore.DocumentData;
  const paid = ((charge.paidIdr as number) ?? 0) + a.receivedAmountIdr;
  const covered = paid >= (charge.amountIdr as number);
  tx.update(a.payRef, { status: 'verified', receivedAmountIdr: a.receivedAmountIdr, reviewNote: a.note, reviewedBy: actor.uid, reviewedAt: now });
  tx.set(db().collection('ledger').doc(), {
    type: 'customer_payment',
    purpose: 'extra_charge',
    account: 'customer_advance',
    direction: 'in',
    amountIdr: a.receivedAmountIdr,
    orderId: a.payment.orderId,
    orderNo: a.payment.orderNo,
    customerId: a.payment.customerId,
    paymentId: a.paymentId,
    extraChargeId: charge.id,
    quotationId: a.payment.quotationId,
    methodId: a.payment.methodId,
    note: a.note,
    createdAt: now,
    createdBy: actor.uid,
  });
  tx.update(a.orderRef, {
    'extraCharge.paidIdr': paid,
    'extraCharge.status': covered ? 'paid' : 'awaiting_payment',
    overpaidIdr: FieldValue.increment(Math.max(0, paid - (charge.amountIdr as number))),
    updatedAt: now,
  });
  const remaining = (charge.amountIdr as number) - paid;
  tx.set(a.orderRef.collection('events').doc(), {
    customerId: a.order.customerId,
    type: 'payment_verified',
    from: null,
    to: null,
    note: covered
      ? 'Pembayaran tagihan tambahan kargo terverifikasi'
      : `Pembayaran tagihan tambahan Rp${a.receivedAmountIdr.toLocaleString('id-ID')} diterima. Sisa Rp${remaining.toLocaleString('id-ID')}`,
    visibleToCustomer: true,
    actorId: actor.uid,
    actorRole: actor.role,
    actorName: actor.email,
    createdAt: now,
  });
  writeAudit(
    tx,
    actor,
    { action: 'payment.verify', targetType: 'payment', targetId: a.paymentId, after: { status: 'verified', receivedAmountIdr: a.receivedAmountIdr, purpose: 'extra_charge' } },
    a.ip,
  );
  return { id: a.paymentId, orderStatus: a.order.status as OrderStatus, paidIdr: paid, remainingIdr: Math.max(0, remaining) };
}

export async function rejectPayment(actor: AuthUser, paymentId: string, reason: string, ip?: string) {
  return db().runTransaction(async (tx) => {
    const { payRef, orderRef, order, extra } = await loadForReview(tx, paymentId);
    const now = FieldValue.serverTimestamp();
    tx.update(payRef, { status: 'rejected', reviewNote: reason, reviewedBy: actor.uid, reviewedAt: now });
    if (extra) tx.update(orderRef, { 'extraCharge.status': 'awaiting_payment', updatedAt: now });
    else tx.update(orderRef, { status: 'awaiting_payment', statusUpdatedAt: now, updatedAt: now });
    tx.set(orderRef.collection('events').doc(), {
      customerId: order.customerId,
      type: 'payment_rejected',
      from: extra ? null : 'payment_verification',
      to: extra ? null : 'awaiting_payment',
      note: `Pembayaran belum bisa diverifikasi: ${reason}`,
      visibleToCustomer: true,
      actorId: actor.uid,
      actorRole: actor.role,
      actorName: actor.email,
      createdAt: now,
    });
    writeAudit(tx, actor, { action: 'payment.reject', targetType: 'payment', targetId: paymentId, after: { status: 'rejected' }, meta: { reason } }, ip);
    return { id: paymentId, orderStatus: (extra ? order.status : 'awaiting_payment') as OrderStatus };
  });
}

export async function listPayments(status: string | undefined, limit = 100) {
  let q: FirebaseFirestore.Query = db().collection('payments');
  if (status) q = q.where('status', '==', status);
  const snap = await q.orderBy('createdAt', 'desc').limit(limit).get();
  return snap.docs.map((d) => docJson(d));
}
