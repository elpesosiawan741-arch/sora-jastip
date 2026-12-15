import { Router, type Response } from 'express';
import { expenseInputSchema, expenseVoidSchema, periodSchema, refundInputSchema, toCsv } from '@sora/shared';
import { badRequest, parse } from '../../http';
import { requirePermission, requireUser } from '../../middleware/auth';
import { createExpense, ledgerBetween, listExpenses, orderFinance, periodReport, reconciliation, refundOrder, voidExpense } from '../../services/finance';

export const adminFinanceRouter = Router();
const p = (v: unknown) => v as string;

function period(query: unknown) {
  const { from, to } = parse(periodSchema, query);
  const f = new Date(from);
  const t = new Date(to);
  if (t <= f) throw badRequest('Periode tidak valid');
  return { f, t };
}

function sendCsv(res: Response, name: string, csv: string) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send('﻿' + csv); // BOM so Excel reads UTF-8
}

adminFinanceRouter.post('/orders/:id/refunds', requirePermission('refunds.write'), async (req, res) => {
  const user = requireUser(req);
  res.status(201).json(await refundOrder(user, p(req.params.id), parse(refundInputSchema, req.body), req.ip));
});

adminFinanceRouter.get('/orders/:id/finance', requirePermission('reports.read'), async (req, res) => {
  res.json(await orderFinance(p(req.params.id)));
});

adminFinanceRouter.get('/expenses', requirePermission('reports.read'), async (req, res) => {
  const { f, t } = period(req.query);
  res.json({ expenses: await listExpenses(f, t) });
});

adminFinanceRouter.post('/expenses', requirePermission('expenses.write'), async (req, res) => {
  const user = requireUser(req);
  res.status(201).json(await createExpense(user, parse(expenseInputSchema, req.body), req.ip));
});

adminFinanceRouter.post('/expenses/:id/void', requirePermission('expenses.write'), async (req, res) => {
  const user = requireUser(req);
  res.json(await voidExpense(user, p(req.params.id), parse(expenseVoidSchema, req.body).reason, req.ip));
});

const LEDGER_COLUMNS = [
  { key: 'createdAt', label: 'Waktu' },
  { key: 'type', label: 'Jenis' },
  { key: 'direction', label: 'Arah' },
  { key: 'amountIdr', label: 'Jumlah (IDR)' },
  { key: 'orderNo', label: 'Order' },
  { key: 'account', label: 'Akun' },
  { key: 'note', label: 'Catatan' },
  { key: 'id', label: 'ID' },
];

adminFinanceRouter.get('/ledger', requirePermission('ledger.read'), async (req, res) => {
  const { f, t } = period(req.query);
  res.json({ entries: await ledgerBetween(f, t, 1000) });
});

adminFinanceRouter.get('/ledger.csv', requirePermission('ledger.read'), async (req, res) => {
  const { f, t } = period(req.query);
  sendCsv(res, 'buku-besar.csv', toCsv(await ledgerBetween(f, t), LEDGER_COLUMNS));
});

adminFinanceRouter.get('/reports/summary', requirePermission('reports.read'), async (req, res) => {
  const { f, t } = period(req.query);
  res.json(await periodReport(f, t));
});

adminFinanceRouter.get('/reports/orders.csv', requirePermission('reports.read'), async (req, res) => {
  const { f, t } = period(req.query);
  const r = await periodReport(f, t);
  sendCsv(
    res,
    'laba-per-order.csv',
    toCsv(r.orders, [
      { key: 'orderNo', label: 'Order' },
      { key: 'customerName', label: 'Pelanggan' },
      { key: 'deliveredAt', label: 'Diterima' },
      { key: 'shippingMode', label: 'Cara kirim' },
      { key: 'customerPaymentsIdr', label: 'Pembayaran' },
      { key: 'refundsIdr', label: 'Refund' },
      { key: 'netRevenueIdr', label: 'Pendapatan bersih' },
      { key: 'purchaseCostIdr', label: 'Biaya pembelian' },
      { key: 'cargoCostIdr', label: 'Biaya kargo & bea' },
      { key: 'otherCostIdr', label: 'Biaya lain' },
      { key: 'contributionIdr', label: 'Kontribusi' },
      { key: 'marginPercent', label: 'Margin %' },
    ]),
  );
});

adminFinanceRouter.get('/reports/reconciliation', requirePermission('reports.read'), async (req, res) => {
  const { f, t } = period(req.query);
  res.json(await reconciliation(f, t));
});

adminFinanceRouter.get('/reports/reconciliation.csv', requirePermission('reports.read'), async (req, res) => {
  const { f, t } = period(req.query);
  const r = await reconciliation(f, t);
  sendCsv(
    res,
    'rekonsiliasi-pembayaran.csv',
    toCsv(r.rows, [
      { key: 'verifiedAt', label: 'Diverifikasi' },
      { key: 'paidAt', label: 'Waktu transfer' },
      { key: 'orderNo', label: 'Order' },
      { key: 'customerName', label: 'Pelanggan' },
      { key: 'senderName', label: 'Nama pengirim' },
      { key: 'method', label: 'Metode' },
      { key: 'purpose', label: 'Untuk' },
      { key: 'reportedIdr', label: 'Dilaporkan' },
      { key: 'receivedIdr', label: 'Diterima' },
      { key: 'differenceIdr', label: 'Selisih' },
      { key: 'paymentId', label: 'ID' },
    ]),
  );
});
