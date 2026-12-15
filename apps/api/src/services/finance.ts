/**
 * Phase 4: refunds, operating expenses, ledger queries and reports.
 * The ledger is append-only: corrections are new entries (e.g. expense_reversal), never edits.
 */
import { FieldValue, Timestamp, type DocumentData } from 'firebase-admin/firestore';
import {
  cashFlow,
  summarizeOrderLedger,
  type expenseInputSchema,
  type FinanceSettings,
  type LedgerLike,
  type refundInputSchema,
} from '@sora/shared';
import type { z } from 'zod';
import { db } from '../firebase';
import { badRequest, conflict, notFound } from '../http';
import type { AuthUser } from '../middleware/auth';
import { writeAudit } from './audit';
import { addEvent } from './operations';
import { docJson, toJson } from './serialize';
import { getSettings } from './settings';

const fmt = (n: number) => `Rp${n.toLocaleString('id-ID')}`;

export function netPaid(order: DocumentData): number {
  return ((order.paidIdr as number | undefined) ?? 0) + ((order.extraCharge?.paidIdr as number | undefined) ?? 0) - ((order.refundedIdr as number | undefined) ?? 0);
}

// ---------- Refunds ----------

export async function refundOrder(actor: AuthUser, orderId: string, input: z.output<typeof refundInputSchema>, ip?: string) {
  if (input.proofPath && !input.proofPath.startsWith(`refunds/${orderId}/`)) throw badRequest('Bukti transfer tidak valid');
  const refundRef = db().collection('refunds').doc();
  return db().runTransaction(async (tx) => {
    const orderRef = db().collection('orders').doc(orderId);
    const snap = await tx.get(orderRef);
    if (!snap.exists) throw notFound('Order tidak ditemukan');
    const order = snap.data()!;
    const refundable = netPaid(order);
    if (input.amountIdr > refundable) throw conflict(`Maksimal yang bisa direfund ${fmt(Math.max(0, refundable))} (total dana diterima dikurangi refund sebelumnya)`);
    const now = FieldValue.serverTimestamp();
    const credit = (order.creditIdr as number | undefined) ?? 0;
    tx.set(refundRef, {
      orderId,
      orderNo: order.orderNo,
      customerId: order.customerId,
      customerName: order.customerName,
      amountIdr: input.amountIdr,
      reason: input.reason,
      paidAt: Timestamp.fromDate(new Date(input.paidAt)),
      bankName: input.bankName,
      accountName: input.accountName,
      accountNumber: input.accountNumber,
      proofPath: input.proofPath,
      note: input.note,
      status: 'paid',
      createdAt: now,
      createdBy: actor.uid,
    });
    tx.set(db().collection('ledger').doc(), {
      type: 'refund',
      account: 'customer_advance',
      direction: 'out',
      amountIdr: input.amountIdr,
      orderId,
      orderNo: order.orderNo,
      customerId: order.customerId,
      refundId: refundRef.id,
      note: input.reason,
      createdAt: now,
      createdBy: actor.uid,
    });
    tx.update(orderRef, {
      refundedIdr: FieldValue.increment(input.amountIdr),
      creditIdr: Math.max(0, credit - input.amountIdr),
      updatedAt: now,
    });
    addEvent(tx, orderRef, order, actor, {
      type: 'refund_paid',
      note: `Dana ${fmt(input.amountIdr)} sudah dikembalikan${input.bankName ? ` ke ${input.bankName}` : ''}. ${input.reason}`,
      visible: true,
    });
    writeAudit(tx, actor, { action: 'refund.create', targetType: 'refund', targetId: refundRef.id, after: { orderId, amountIdr: input.amountIdr, reason: input.reason } }, ip);
    return { id: refundRef.id, refundedIdr: ((order.refundedIdr as number | undefined) ?? 0) + input.amountIdr, remainingRefundableIdr: refundable - input.amountIdr };
  });
}

// ---------- Expenses ----------

export async function createExpense(actor: AuthUser, input: z.output<typeof expenseInputSchema>, ip?: string) {
  const finance = await getSettings<FinanceSettings>('finance');
  const cat = finance.value.expenseCategories.find((c) => c.id === input.categoryId && c.active);
  if (!cat) throw badRequest('Kategori pengeluaran tidak dikenal');
  const ref = db().collection('expenses').doc();
  const ledgerRef = db().collection('ledger').doc();
  const batch = db().batch();
  const now = FieldValue.serverTimestamp();
  const date = Timestamp.fromDate(new Date(input.date));
  batch.set(ref, { ...input, date, categoryLabel: cat.label, voided: false, voidReason: '', ledgerId: ledgerRef.id, createdAt: now, createdBy: actor.uid });
  batch.set(ledgerRef, {
    type: 'expense',
    account: 'operating',
    direction: 'out',
    amountIdr: input.amountIdr,
    orderId: null,
    expenseId: ref.id,
    categoryId: cat.id,
    note: input.description,
    effectiveAt: date,
    createdAt: now,
    createdBy: actor.uid,
  });
  writeAudit(batch, actor, { action: 'expense.create', targetType: 'expense', targetId: ref.id, after: { ...input } }, ip);
  await batch.commit();
  return { id: ref.id };
}

export async function voidExpense(actor: AuthUser, expenseId: string, reason: string, ip?: string) {
  return db().runTransaction(async (tx) => {
    const ref = db().collection('expenses').doc(expenseId);
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound('Pengeluaran tidak ditemukan');
    const e = snap.data()!;
    if (e.voided) throw conflict('Pengeluaran ini sudah dibatalkan');
    const now = FieldValue.serverTimestamp();
    tx.update(ref, { voided: true, voidReason: reason, voidedAt: now, voidedBy: actor.uid });
    tx.set(db().collection('ledger').doc(), {
      type: 'expense_reversal',
      account: 'operating',
      direction: 'in',
      amountIdr: e.amountIdr,
      orderId: null,
      expenseId,
      categoryId: e.categoryId,
      note: `Koreksi: ${reason}`,
      effectiveAt: e.date,
      createdAt: now,
      createdBy: actor.uid,
    });
    writeAudit(tx, actor, { action: 'expense.void', targetType: 'expense', targetId: expenseId, before: { amountIdr: e.amountIdr }, meta: { reason } }, ip);
    return { id: expenseId };
  });
}

export async function listExpenses(from: Date, to: Date) {
  const snap = await db().collection('expenses').where('date', '>=', from).where('date', '<', to).orderBy('date', 'desc').limit(1000).get();
  return snap.docs.map((d) => docJson(d));
}

// ---------- Ledger and reports ----------

export interface LedgerRow extends LedgerLike {
  id: string;
  createdAt: string;
  effectiveAt?: string;
  [k: string]: unknown;
}

/** Ledger entries created within [from, to). */
export async function ledgerBetween(from: Date, to: Date, limit = 5000): Promise<LedgerRow[]> {
  const snap = await db().collection('ledger').where('createdAt', '>=', from).where('createdAt', '<', to).orderBy('createdAt', 'desc').limit(limit).get();
  return snap.docs.map((d) => docJson<LedgerRow>(d));
}

async function ledgerForOrders(orderIds: string[]): Promise<Map<string, LedgerRow[]>> {
  const out = new Map<string, LedgerRow[]>(orderIds.map((id) => [id, []]));
  for (let i = 0; i < orderIds.length; i += 30) {
    const chunk = orderIds.slice(i, i + 30);
    const snap = await db().collection('ledger').where('orderId', 'in', chunk).get();
    for (const d of snap.docs) out.get(d.data().orderId as string)?.push(docJson<LedgerRow>(d));
  }
  return out;
}

export async function orderFinance(orderId: string) {
  const orderSnap = await db().collection('orders').doc(orderId).get();
  if (!orderSnap.exists) throw notFound('Order tidak ditemukan');
  const order = orderSnap.data()!;
  const entries = (await ledgerForOrders([orderId])).get(orderId)!;
  let estimate: Record<string, unknown> | null = null;
  if (order.currentQuotationId) {
    const qi = await db().collection('quotationInternals').doc(order.currentQuotationId as string).get();
    if (qi.exists) {
      const d = qi.data()!;
      estimate = { totalIdr: d.totals?.totalIdr, productMarkupIdr: d.internal?.productMarkupIdr, cargoMarginIdr: d.internal?.cargoMarginIdr };
    }
  }
  const refunds = await db().collection('refunds').where('orderId', '==', orderId).get();
  return {
    summary: summarizeOrderLedger(entries),
    refundableIdr: Math.max(0, netPaid(order)),
    creditIdr: (order.creditIdr as number | undefined) ?? 0,
    estimate,
    ledger: entries.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)),
    refunds: refunds.docs.map((d) => docJson(d)),
  };
}

/**
 * Period report.
 * - Cash: every ledger entry created in the period.
 * - Profit (decision #14): revenue is recognised when the order is delivered; for orders delivered in the period,
 *   all their payments, refunds and direct costs count, whenever they were booked.
 * - Operating expenses: by expense date, net of reversals.
 * - Customer advances: money held for orders not yet delivered (liability), including cancelled orders not yet refunded.
 */
export async function periodReport(from: Date, to: Date) {
  const [cashEntries, deliveredSnap, expenseSnap, openSnap] = await Promise.all([
    ledgerBetween(from, to),
    db().collection('orders').where('deliveredAt', '>=', from).where('deliveredAt', '<', to).get(),
    db().collection('ledger').where('effectiveAt', '>=', from).where('effectiveAt', '<', to).get(),
    db().collection('orders').where('status', 'not-in', ['delivered', 'completed']).get(),
  ]);
  const delivered = deliveredSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as DocumentData & { id: string });
  const byOrder = await ledgerForOrders(delivered.map((o) => o.id));
  const orders = delivered.map((o) => ({
    orderId: o.id,
    orderNo: o.orderNo as string,
    customerName: o.customerName as string,
    deliveredAt: toJson<string>(o.deliveredAt),
    shippingMode: ((o.shippingMode as string | undefined) ?? 'langsung') as 'hemat' | 'langsung',
    ...summarizeOrderLedger(byOrder.get(o.id) ?? []),
  }));
  const byShippingMode = (['hemat', 'langsung'] as const).map((mode) => {
    const rows = orders.filter((o) => o.shippingMode === mode);
    const revenueIdr = rows.reduce((a, o) => a + (o.netRevenueIdr || 0), 0);
    const contributionIdr = rows.reduce((a, o) => a + (o.contributionIdr || 0), 0);
    return { mode, orders: rows.length, revenueIdr, contributionIdr, marginPercent: revenueIdr > 0 ? Math.round((contributionIdr / revenueIdr) * 1000) / 10 : null };
  });
  const sum = (k: keyof (typeof orders)[number]) => orders.reduce((a, o) => a + ((o[k] as number) || 0), 0);
  const revenue = sum('netRevenueIdr');
  const directCost = sum('totalCostIdr');
  const contribution = revenue - directCost;

  const exp = expenseSnap.docs.map((d) => d.data());
  const expensesByCategory = new Map<string, number>();
  for (const e of exp) {
    const sign = e.type === 'expense_reversal' ? -1 : e.type === 'expense' ? 1 : 0;
    if (!sign) continue;
    expensesByCategory.set(e.categoryId, (expensesByCategory.get(e.categoryId) ?? 0) + sign * (e.amountIdr as number));
  }
  const expenses = [...expensesByCategory.values()].reduce((a, b) => a + b, 0);

  const advances = openSnap.docs.map((d) => d.data()).reduce((a, o) => a + Math.max(0, netPaid(o)), 0);
  const creditOwed = openSnap.docs.map((d) => d.data()).reduce((a, o) => a + ((o.creditIdr as number | undefined) ?? 0), 0);
  const finance = await getSettings<FinanceSettings>('finance').catch(() => null);
  const labels = new Map(finance?.value.expenseCategories.map((c) => [c.id, c.label]) ?? []);

  return {
    period: { from: from.toISOString(), to: to.toISOString() },
    cash: cashFlow(cashEntries),
    profit: {
      ordersDelivered: orders.length,
      revenueIdr: revenue,
      directCostIdr: directCost,
      contributionIdr: contribution,
      operatingExpensesIdr: expenses,
      operatingProfitIdr: contribution - expenses,
      marginPercent: revenue > 0 ? Math.round((contribution / revenue) * 1000) / 10 : null,
    },
    byShippingMode,
    expensesByCategory: [...expensesByCategory.entries()].map(([id, amountIdr]) => ({ id, label: labels.get(id) ?? id, amountIdr })),
    balances: { customerAdvancesIdr: advances, creditOwedIdr: creditOwed },
    orders: orders.sort((a, b) => (a.deliveredAt < b.deliveredAt ? -1 : 1)),
  };
}

/** Verified payments in a period, for matching against the bank statement. */
export async function reconciliation(from: Date, to: Date) {
  const snap = await db().collection('payments').where('reviewedAt', '>=', from).where('reviewedAt', '<', to).orderBy('reviewedAt', 'desc').get();
  const rows = snap.docs
    .map((d) => docJson<Record<string, any>>(d))
    .filter((p) => p.status === 'verified')
    .map((p) => ({
      paymentId: p.id,
      orderNo: p.orderNo,
      customerName: p.customerName,
      purpose: p.purpose ?? 'order',
      method: p.methodLabel,
      senderName: p.senderName,
      paidAt: p.paidAt,
      verifiedAt: p.reviewedAt,
      reportedIdr: p.amountIdr,
      receivedIdr: p.receivedAmountIdr,
      differenceIdr: (p.receivedAmountIdr ?? 0) - p.amountIdr,
    }));
  const byMethod = new Map<string, number>();
  for (const r of rows) byMethod.set(r.method, (byMethod.get(r.method) ?? 0) + (r.receivedIdr ?? 0));
  return { rows, byMethod: [...byMethod.entries()].map(([method, amountIdr]) => ({ method, amountIdr })) };
}
