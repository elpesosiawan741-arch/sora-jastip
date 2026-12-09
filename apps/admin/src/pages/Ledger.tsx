import { useState } from 'react';
import { Link } from 'react-router';
import { Alert, Button, Card, PageLoader, apiDownload, cx, errorMessage } from '@sora/client';
import { formatDateTime, formatIdr } from '@sora/shared';
import { MonthPicker, currentMonth, periodQuery } from '../components/PeriodPicker';
import { useApi } from '../useApi';

const TYPE_LABELS: Record<string, string> = {
  customer_payment: 'Pembayaran pelanggan',
  refund: 'Refund',
  purchase_cost: 'Biaya pembelian',
  cargo_cost: 'Biaya kargo',
  customs_cost: 'Biaya bea cukai',
  other_cost: 'Biaya lain order',
  expense: 'Pengeluaran operasional',
  expense_reversal: 'Koreksi pengeluaran',
};

interface Entry {
  id: string;
  type: string;
  direction: 'in' | 'out';
  amountIdr: number;
  orderId?: string | null;
  orderNo?: string;
  note?: string;
  createdAt: string;
}

export function LedgerPage() {
  const [month, setMonth] = useState(currentMonth());
  const pq = periodQuery(month);
  const res = useApi<{ entries: Entry[] }>(`/admin/ledger?${pq}`);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Buku besar</h1>
        <div className="flex items-end gap-2">
          <MonthPicker value={month} onChange={setMonth} />
          <Button variant="secondary" onClick={() => apiDownload(`/admin/ledger.csv?${pq}`, `buku-besar-${month}.csv`).catch((e) => setError(errorMessage(e)))}>Unduh CSV</Button>
        </div>
      </div>
      <p className="text-sm text-ink-600">Setiap uang masuk dan keluar tercatat otomatis dan tidak bisa diubah atau dihapus. Koreksi selalu berupa entri baru.</p>
      {error && <Alert tone="error">{error}</Alert>}
      {res.loading && !res.data && <PageLoader />}
      {res.error && <Alert tone="error">{res.error}</Alert>}
      <Card>
        {res.data?.entries.length === 0 && <p className="text-sm text-ink-500">Belum ada entri di periode ini.</p>}
        <ul className="divide-y divide-ink-100 text-sm">
          {res.data?.entries.map((e) => (
            <li key={e.id} className="flex items-start justify-between gap-3 py-2">
              <div>
                <p className="font-medium">
                  {TYPE_LABELS[e.type] ?? e.type}
                  {e.orderId && e.orderNo && (
                    <>
                      {' · '}
                      <Link to={`/orders/${e.orderId}`} className="text-brand-700">{e.orderNo}</Link>
                    </>
                  )}
                </p>
                <p className="text-xs text-ink-500">{formatDateTime(e.createdAt)}{e.note && ` · ${e.note}`}</p>
              </div>
              <p className={cx('whitespace-nowrap font-medium', e.direction === 'in' ? 'text-emerald-700' : 'text-ink-900')}>
                {e.direction === 'in' ? '+' : '−'}{formatIdr(e.amountIdr)}
              </p>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
