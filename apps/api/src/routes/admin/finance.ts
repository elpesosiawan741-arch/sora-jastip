import { Router, type Response } from 'express';
import { WEIGHT_FLAG_LABELS as FLAG_LABELS, WEIGHT_SOURCE_LABELS, expenseInputSchema, expenseVoidSchema, periodSchema, refundInputSchema, toCsv } from '@sora/shared';
import { badRequest, parse } from '../../http';
import { requirePermission, requireUser } from '../../middleware/auth';
import { weightAccuracyReport } from '../../services/weightReport';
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

/** Optional period: no from/to = all weighed orders. */
function optionalPeriod(query: Record<string, unknown>) {
  if (!query.from && !query.to) return { f: null, t: null };
  return period(query);
}

adminFinanceRouter.get('/reports/weight-accuracy', requirePermission('reports.read'), async (req, res) => {
  const { f, t } = optionalPeriod(req.query);
  res.json(await weightAccuracyReport(f, t));
});

adminFinanceRouter.get('/reports/weight-accuracy.csv', requirePermission('reports.read'), async (req, res) => {
  const { f, t } = optionalPeriod(req.query);
  const r = await weightAccuracyReport(f, t);
  sendCsv(
    res,
    'prediksi-vs-berat-asli.csv',
    toCsv(
      r.rows.map((row) => ({ ...row, estimateSource: WEIGHT_SOURCE_LABELS[row.estimateSource], flag: FLAG_LABELS[row.flag] })),
      [
        { key: 'weighedAt', label: 'Ditimbang' },
        { key: 'orderNo', label: 'Order' },
        { key: 'customerName', label: 'Pelanggan' },
        { key: 'orderSource', label: 'Jenis order' },
        { key: 'estimateSource', label: 'Sumber estimasi' },
        { key: 'aiPredictedKg', label: 'Prediksi AI asli (kg)' },
        { key: 'quotedWeightKg', label: 'Penawaran berat (kg)' },
        { key: 'quotedVolumetricKg', label: 'Penawaran volume (kg)' },
        { key: 'quotedChargeableKg', label: 'Penawaran ditagih (kg)' },
        { key: 'actualWeightKg', label: 'Asli berat (kg)' },
        { key: 'actualVolumetricKg', label: 'Asli volume (kg)' },
        { key: 'actualChargeableKg', label: 'Asli ditagih (kg)' },
        { key: 'differenceKg', label: 'Selisih (kg)' },
        { key: 'differencePercent', label: 'Selisih ditagih %' },
        { key: 'rawDifferencePercent', label: 'Selisih sebelum pembulatan %' },
        { key: 'flag', label: 'Status' },
        { key: 'quotedCargoIdr', label: 'Ongkir penawaran' },
        { key: 'extraChargeIdr', label: 'Tagihan tambahan' },
        { key: 'extraChargeStatus', label: 'Status tagihan tambahan' },
        { key: 'creditIdr', label: 'Kredit ke pelanggan' },
        { key: 'plannedMarginIdr', label: 'Margin kargo rencana' },
        { key: 'actualMarginIdr', label: 'Margin kargo aktual' },
        { key: 'marginImpactIdr', label: 'Dampak ke margin' },
      ],
    ),
  );
});
