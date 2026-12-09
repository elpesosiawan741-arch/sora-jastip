import { useState, type FormEvent } from 'react';
import { ref, uploadBytes } from 'firebase/storage';
import { Alert, Button, Card, Field, Input, api, errorMessage, fb, useAuth } from '@sora/client';
import { formatDateTime, formatIdr, hasPermission, type OrderFinance } from '@sora/shared';
import { useApi } from '../useApi';
import { StorageImage } from './StorageImage';

interface FinanceResponse {
  summary: OrderFinance;
  refundableIdr: number;
  creditIdr: number;
  estimate: { totalIdr?: number; productMarkupIdr?: number; cargoMarginIdr?: number } | null;
  ledger: { id: string; type: string; amountIdr: number; note?: string; createdAt: string }[];
  refunds: { id: string; amountIdr: number; reason: string; paidAt: string; bankName: string; accountName: string; accountNumber: string; proofPath: string }[];
}

const LEDGER_LABELS: Record<string, string> = {
  customer_payment: 'Pembayaran pelanggan',
  refund: 'Refund',
  purchase_cost: 'Biaya beli (Jepang)',
  cargo_cost: 'Biaya kargo',
  customs_cost: 'Bea/pajak',
  other_cost: 'Biaya lain',
};

/** Finance view of one order: actual money in/out vs the quotation estimate, plus refunds. */
export function FinancePanel({ orderId, refundedIdr }: { orderId: string; refundedIdr: number }) {
  const { role } = useAuth();
  // refundedIdr in the path makes the panel refetch when a refund lands (the order doc updates live).
  const fin = useApi<FinanceResponse>(`/admin/orders/${orderId}/finance?r=${refundedIdr}`);
  const [showForm, setShowForm] = useState(false);
  const d = fin.data;
  const s = d?.summary;
  const estProfit = d?.estimate ? (d.estimate.productMarkupIdr ?? 0) + (d.estimate.cargoMarginIdr ?? 0) : null;

  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Keuangan order</h2>
        {d && hasPermission(role, 'refunds.write') && d.refundableIdr > 0 && (
          <Button type="button" variant="secondary" onClick={() => setShowForm((v) => !v)}>
            {showForm ? 'Tutup' : 'Catat refund'}
          </Button>
        )}
      </div>
      {fin.error && <Alert tone="error">{fin.error}</Alert>}
      {s && d && (
        <>
          <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
            <Stat label="Dana diterima" value={s.customerPaymentsIdr} />
            <Stat label="Refund" value={-s.refundsIdr} />
            <Stat label="Pendapatan bersih" value={s.netRevenueIdr} strong />
            <Stat label="Biaya beli" value={-s.purchaseCostIdr} />
            <Stat label="Biaya kargo + bea" value={-s.cargoCostIdr} />
            <Stat label="Biaya lain" value={-s.otherCostIdr} />
            <Stat label="Kontribusi (aktual)" value={s.contributionIdr} strong />
            <div>
              <dt className="text-ink-500">Margin</dt>
              <dd className="font-medium">{s.marginPercent == null ? '–' : `${s.marginPercent.toFixed(1)}%`}</dd>
            </div>
            {estProfit != null && <Stat label="Estimasi laba di quotation" value={estProfit} />}
            <Stat label="Bisa direfund" value={d.refundableIdr} />
            {d.creditIdr > 0 && <Stat label="Kredit pelanggan" value={d.creditIdr} />}
          </dl>
          <p className="mt-2 text-xs text-ink-500">Kontribusi aktual hanya menghitung biaya yang sudah dicatat. Biaya kargo masuk saat biaya batch kirim dicatat.</p>

          {showForm && (
            <RefundForm
              orderId={orderId}
              max={d.refundableIdr}
              onDone={async () => {
                setShowForm(false);
                await fin.reload();
              }}
            />
          )}

          {d.refunds.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-semibold">Refund</h3>
              <ul className="mt-1 divide-y divide-ink-100 text-sm">
                {d.refunds.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
                    <div>
                      <p className="font-medium">{formatIdr(r.amountIdr)} · {formatDateTime(r.paidAt)}</p>
                      <p className="text-ink-600">{r.reason}</p>
                      {(r.bankName || r.accountNumber) && (
                        <p className="text-xs text-ink-500">
                          {r.bankName} {r.accountNumber} {r.accountName && `a.n. ${r.accountName}`}
                        </p>
                      )}
                    </div>
                    {r.proofPath && <StorageImage path={r.proofPath} className="h-16 w-16 rounded object-cover" />}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {d.ledger.length > 0 && (
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer font-semibold">Entri buku besar ({d.ledger.length})</summary>
              <ul className="mt-1 divide-y divide-ink-100">
                {d.ledger.map((e) => (
                  <li key={e.id} className="flex justify-between gap-3 py-1.5">
                    <span>
                      {LEDGER_LABELS[e.type] ?? e.type}
                      <span className="block text-xs text-ink-500">{formatDateTime(e.createdAt)}{e.note ? ` · ${e.note}` : ''}</span>
                    </span>
                    <span className="font-medium tabular-nums">{formatIdr(e.amountIdr)}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </Card>
  );
}

function Stat({ label, value: raw, strong }: { label: string; value: number; strong?: boolean }) {
  const value = raw === 0 ? 0 : raw; // avoid "-Rp 0"
  return (
    <div>
      <dt className="text-ink-500">{label}</dt>
      <dd className={`tabular-nums ${strong ? 'font-semibold' : 'font-medium'} ${value < 0 ? 'text-red-700' : ''}`}>{formatIdr(value)}</dd>
    </div>
  );
}

function RefundForm({ orderId, max, onDone }: { orderId: string; max: number; onDone: () => Promise<void> }) {
  const [f, setF] = useState({ amountIdr: String(max), reason: '', paidAt: new Date().toISOString().slice(0, 10), bankName: '', accountName: '', accountNumber: '', note: '' });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      let proofPath = '';
      if (file) {
        const ext = file.type === 'application/pdf' ? 'pdf' : (file.name.split('.').pop() ?? 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg';
        proofPath = `refunds/${orderId}/${crypto.randomUUID().replace(/-/g, '')}.${ext}`;
        await uploadBytes(ref(fb().storage, proofPath), file, { contentType: file.type });
      }
      await api(`/admin/orders/${orderId}/refunds`, {
        body: { ...f, amountIdr: Number(f.amountIdr), paidAt: new Date(`${f.paidAt}T12:00`).toISOString(), proofPath },
      });
      await onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-3 rounded-lg bg-ink-50 p-4">
      <p className="text-sm text-ink-600">Catat refund setelah transfer ke pelanggan dilakukan. Maksimal {formatIdr(max)}. Refund tidak bisa dihapus.</p>
      {error && <Alert tone="error">{error}</Alert>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Jumlah (Rp)">
          <Input type="number" min={1} max={max} required value={f.amountIdr} onChange={set('amountIdr')} />
        </Field>
        <Field label="Tanggal transfer">
          <Input type="date" required value={f.paidAt} onChange={set('paidAt')} />
        </Field>
        <Field label="Alasan (terlihat pelanggan)">
          <Input required minLength={3} value={f.reason} onChange={set('reason')} />
        </Field>
        <Field label="Bank">
          <Input value={f.bankName} onChange={set('bankName')} />
        </Field>
        <Field label="Nama rekening">
          <Input value={f.accountName} onChange={set('accountName')} />
        </Field>
        <Field label="No. rekening">
          <Input value={f.accountNumber} onChange={set('accountNumber')} />
        </Field>
        <Field label="Bukti transfer (gambar/PDF)">
          <Input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </Field>
        <Field label="Catatan tambahan">
          <Input value={f.note} onChange={set('note')} />
        </Field>
      </div>
      <Button type="submit" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan refund'}</Button>
    </form>
  );
}
