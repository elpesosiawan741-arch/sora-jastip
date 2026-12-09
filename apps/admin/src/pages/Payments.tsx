import { useSearchParams } from 'react-router';
import { Alert, PageLoader, Select } from '@sora/client';
import { PAYMENT_STATUS_LABELS, type PaymentDoc, type PaymentStatus } from '@sora/shared';
import { PaymentCard } from '../components/PaymentCard';
import { useApi } from '../useApi';

export function PaymentsPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? 'submitted';
  const res = useApi<{ payments: (PaymentDoc & { id: string })[] }>(`/admin/payments${status === 'all' ? '' : `?status=${status}`}`);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Pembayaran</h1>
        <Select aria-label="Filter status" className="sm:max-w-xs" value={status} onChange={(e) => setParams({ status: e.target.value })}>
          {(['submitted', 'verified', 'rejected'] as PaymentStatus[]).map((s) => (
            <option key={s} value={s}>
              {PAYMENT_STATUS_LABELS[s]}
            </option>
          ))}
          <option value="all">Semua</option>
        </Select>
      </div>
      {res.loading && !res.data && <PageLoader />}
      {res.error && <Alert tone="error">{res.error}</Alert>}
      {res.data && res.data.payments.length === 0 && <p className="text-sm text-ink-500">Tidak ada pembayaran dengan status ini.</p>}
      <div className="space-y-3">
        {res.data?.payments.map((p) => (
          <PaymentCard key={p.id} p={p} showOrder />
        ))}
      </div>
    </div>
  );
}
