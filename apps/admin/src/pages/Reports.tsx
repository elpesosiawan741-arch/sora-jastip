import { useState } from 'react';
import { Link } from 'react-router';
import { Alert, Button, Card, PageLoader, apiDownload, cx, errorMessage } from '@sora/client';
import { formatDateTime, formatIdr } from '@sora/shared';
import { MonthPicker, currentMonth, periodQuery } from '../components/PeriodPicker';
import { useApi } from '../useApi';

interface Report {
  cash: { inIdr: number; outIdr: number; netIdr: number };
  profit: {
    ordersDelivered: number;
    revenueIdr: number;
    directCostIdr: number;
    contributionIdr: number;
    operatingExpensesIdr: number;
    operatingProfitIdr: number;
    marginPercent: number | null;
  };
  byShippingMode?: { mode: 'hemat' | 'langsung'; orders: number; revenueIdr: number; contributionIdr: number; marginPercent: number | null }[];
  expensesByCategory: { id: string; label: string; amountIdr: number }[];
  balances: { customerAdvancesIdr: number; creditOwedIdr: number };
  orders: {
    orderId: string;
    orderNo: string;
    customerName: string;
    deliveredAt: string;
    shippingMode?: 'hemat' | 'langsung';
    netRevenueIdr: number;
    purchaseCostIdr: number;
    cargoCostIdr: number;
    otherCostIdr: number;
    contributionIdr: number;
    marginPercent: number | null;
  }[];
}

interface Recon {
  rows: { paymentId: string; orderNo: string; customerName: string; method: string; senderName: string; verifiedAt: string; reportedIdr: number; receivedIdr: number; differenceIdr: number; purpose: string }[];
  byMethod: { method: string; amountIdr: number }[];
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'good' | 'bad' }) {
  return (
    <div className="rounded-2xl bg-white p-4 ring-1 ring-ink-100">
      <p className="text-xs text-ink-500">{label}</p>
      <p className={cx('mt-1 text-xl font-bold tracking-tight', tone === 'good' && 'text-emerald-700', tone === 'bad' && 'text-red-700')}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-ink-500">{hint}</p>}
    </div>
  );
}

export function ReportsPage() {
  const [month, setMonth] = useState(currentMonth());
  const pq = periodQuery(month);
  const r = useApi<Report>(`/admin/reports/summary?${pq}`);
  const rec = useApi<Recon>(`/admin/reports/reconciliation?${pq}`);
  const [error, setError] = useState<string | null>(null);
  const dl = (path: string, name: string) => apiDownload(`${path}?${pq}`, `${name}-${month}.csv`).catch((e) => setError(errorMessage(e)));
  const d = r.data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Laporan keuangan</h1>
        <MonthPicker value={month} onChange={setMonth} />
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {r.error && <Alert tone="error">{r.error}</Alert>}
      {r.loading && !d && <PageLoader />}
      {d && (
        <>
          <section className="space-y-2">
            <h2 className="font-semibold">Laba (pendapatan diakui saat order Diterima Pelanggan)</h2>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <Stat label="Order diterima" value={String(d.profit.ordersDelivered)} />
              <Stat label="Pendapatan bersih" value={formatIdr(d.profit.revenueIdr)} hint="pembayaran − refund" />
              <Stat label="Biaya langsung" value={formatIdr(d.profit.directCostIdr)} hint="pembelian + kargo + bea" />
              <Stat label="Kontribusi" value={formatIdr(d.profit.contributionIdr)} hint={d.profit.marginPercent != null ? `margin ${d.profit.marginPercent}%` : undefined} />
              <Stat label="Pengeluaran operasional" value={formatIdr(d.profit.operatingExpensesIdr)} />
              <Stat label="Laba operasional" value={formatIdr(d.profit.operatingProfitIdr)} tone={d.profit.operatingProfitIdr >= 0 ? 'good' : 'bad'} />
            </div>
          </section>
          <section className="space-y-2">
            <h2 className="font-semibold">Arus kas & saldo</h2>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <Stat label="Kas masuk" value={formatIdr(d.cash.inIdr)} />
              <Stat label="Kas keluar" value={formatIdr(d.cash.outIdr)} />
              <Stat label="Kas bersih" value={formatIdr(d.cash.netIdr)} tone={d.cash.netIdr >= 0 ? 'good' : 'bad'} />
              <Stat label="Titipan pelanggan" value={formatIdr(d.balances.customerAdvancesIdr)} hint="dana order yang belum diterima pelanggan (saat ini)" />
              <Stat label="Saldo pengembalian" value={formatIdr(d.balances.creditOwedIdr)} hint="yang masih harus direfund (saat ini)" />
            </div>
          </section>
          <div className="grid gap-5 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold">Laba per order</h2>
                <Button size="sm" variant="secondary" onClick={() => dl('/admin/reports/orders.csv', 'laba-per-order')}>Unduh CSV</Button>
              </div>
              {d.orders.length === 0 ? (
                <p className="mt-3 text-sm text-ink-500">Belum ada order yang diterima pelanggan di periode ini.</p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-ink-500">
                      <tr>
                        <th className="py-1.5">Order</th>
                        <th className="py-1.5 text-right">Pendapatan</th>
                        <th className="py-1.5 text-right">Biaya</th>
                        <th className="py-1.5 text-right">Kontribusi</th>
                        <th className="py-1.5 text-right">Margin</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ink-100">
                      {d.orders.map((o) => (
                        <tr key={o.orderId}>
                          <td className="py-1.5">
                            <Link to={`/orders/${o.orderId}`} className="font-medium text-brand-700">{o.orderNo}</Link>
                            <span className="block text-xs text-ink-500">
                              {o.customerName} · {formatDateTime(o.deliveredAt)}
                              {o.shippingMode === 'hemat' && ' · Hemat'}
                            </span>
                          </td>
                          <td className="py-1.5 text-right">{formatIdr(o.netRevenueIdr)}</td>
                          <td className="py-1.5 text-right">{formatIdr(o.purchaseCostIdr + o.cargoCostIdr + o.otherCostIdr)}</td>
                          <td className={cx('py-1.5 text-right', o.contributionIdr < 0 && 'text-red-700')}>{formatIdr(o.contributionIdr)}</td>
                          <td className="py-1.5 text-right">{o.marginPercent != null ? `${o.marginPercent}%` : '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {d.byShippingMode?.some((m) => m.mode === 'hemat' && m.orders > 0) && (
                <div className="mt-4 rounded-lg bg-ink-50 p-3 text-sm">
                  <p className="text-xs font-semibold text-ink-600">Per cara kirim</p>
                  <ul className="mt-1 space-y-1">
                    {d.byShippingMode.map((m) => (
                      <li key={m.mode} className="flex flex-wrap justify-between gap-2">
                        <span>{m.mode === 'hemat' ? 'Hemat' : 'Langsung'} · {m.orders} order</span>
                        <span>
                          kontribusi {formatIdr(m.contributionIdr)}
                          {m.marginPercent != null && ` (${m.marginPercent}%)`}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
            <Card>
              <h2 className="font-semibold">Pengeluaran per kategori</h2>
              {d.expensesByCategory.length === 0 ? (
                <p className="mt-3 text-sm text-ink-500">Belum ada.</p>
              ) : (
                <ul className="mt-3 divide-y divide-ink-100 text-sm">
                  {d.expensesByCategory.map((e) => (
                    <li key={e.id} className="flex justify-between py-1.5"><span>{e.label}</span><span>{formatIdr(e.amountIdr)}</span></li>
                  ))}
                </ul>
              )}
              <Link to="/expenses" className="mt-3 block text-sm font-medium text-brand-700">Kelola pengeluaran →</Link>
            </Card>
          </div>
        </>
      )}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Rekonsiliasi pembayaran</h2>
          <Button size="sm" variant="secondary" onClick={() => dl('/admin/reports/reconciliation.csv', 'rekonsiliasi')}>Unduh CSV</Button>
        </div>
        <p className="mt-1 text-sm text-ink-600">Pembayaran yang diverifikasi di periode ini, untuk dicocokkan dengan mutasi rekening.</p>
        {rec.data && (
          <>
            <p className="mt-3 text-sm">{rec.data.byMethod.map((m) => `${m.method}: ${formatIdr(m.amountIdr)}`).join(' · ') || 'Belum ada pembayaran.'}</p>
            {rec.data.rows.length > 0 && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-ink-500">
                    <tr><th className="py-1.5">Diverifikasi</th><th>Order</th><th>Pengirim</th><th>Metode</th><th className="text-right">Dilaporkan</th><th className="text-right">Diterima</th><th className="text-right">Selisih</th></tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {rec.data.rows.map((p) => (
                      <tr key={p.paymentId}>
                        <td className="py-1.5">{formatDateTime(p.verifiedAt)}</td>
                        <td>{p.orderNo}{p.purpose === 'extra_charge' && ' (tambahan)'}</td>
                        <td>{p.senderName || p.customerName}</td>
                        <td>{p.method}</td>
                        <td className="text-right">{formatIdr(p.reportedIdr)}</td>
                        <td className="text-right">{formatIdr(p.receivedIdr)}</td>
                        <td className={cx('text-right', p.differenceIdr !== 0 && 'text-amber-700')}>{formatIdr(p.differenceIdr)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
