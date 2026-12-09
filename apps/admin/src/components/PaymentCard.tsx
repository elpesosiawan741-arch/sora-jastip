import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { getDownloadURL, ref } from 'firebase/storage';
import { Alert, Button, Field, Input, api, cx, errorMessage, fb, useAuth } from '@sora/client';
import { PAYMENT_STATUS_LABELS, formatDateTime, formatIdr, hasPermission, type PaymentDoc } from '@sora/shared';

function ProofLink({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    getDownloadURL(ref(fb().storage, path))
      .then((u) => alive && setUrl(u))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [path]);
  if (failed) return <span className="text-xs text-red-700">Bukti tidak bisa dibuka</span>;
  if (!url) return <div className="h-24 w-24 animate-pulse rounded-lg bg-ink-100" />;
  if (path.endsWith('.pdf')) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-brand-700">
        Buka bukti (PDF)
      </a>
    );
  }
  return (
    <a href={url} target="_blank" rel="noopener noreferrer">
      <img src={url} alt="Bukti transfer" className="h-24 w-24 rounded-lg object-cover ring-1 ring-ink-100" />
    </a>
  );
}

export function PaymentCard({ p, showOrder }: { p: PaymentDoc & { id: string }; showOrder?: boolean }) {
  const { role } = useAuth();
  const canVerify = hasPermission(role, 'payments.verify') && p.status === 'submitted';
  const [mode, setMode] = useState<'verify' | 'reject' | null>(null);
  const [amount, setAmount] = useState(String(p.amountIdr));
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'verify') {
        const r = await api<{ orderStatus: string; remainingIdr: number }>(`/admin/payments/${p.id}/verify`, { body: { receivedAmountIdr: Number(amount), note: text } });
        setDone(r.remainingIdr > 0 ? `Terverifikasi. Sisa tagihan ${formatIdr(r.remainingIdr)}.` : 'Terverifikasi. Order lunas.');
      } else {
        await api(`/admin/payments/${p.id}/reject`, { body: { reason: text } });
        setDone('Pembayaran ditolak. Pelanggan diminta mengirim ulang.');
      }
      setMode(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl p-4 ring-1 ring-ink-100">
      <div className="flex flex-col gap-4 sm:flex-row">
        <ProofLink path={p.proofPath} />
        <div className="min-w-0 flex-1 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="font-semibold">
              {formatIdr(p.amountIdr)} · {p.methodLabel}
              {p.purpose === 'extra_charge' && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-normal text-amber-900">tagihan tambahan kargo</span>}
            </p>
            <span
              className={cx(
                'rounded-full px-2.5 py-0.5 text-xs font-medium',
                p.status === 'verified' ? 'bg-emerald-50 text-emerald-800' : p.status === 'rejected' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900',
              )}
            >
              {PAYMENT_STATUS_LABELS[p.status]}
            </span>
          </div>
          {showOrder && (
            <p>
              <Link to={`/orders/${p.orderId}`} className="font-medium text-brand-700">
                {p.orderNo}
              </Link>{' '}
              · {p.customerName}
            </p>
          )}
          <p className="text-ink-600">
            Tagihan saat kirim {formatIdr(p.expectedIdr)} · transfer {formatDateTime(p.paidAt)}
            {p.senderName && ` · pengirim ${p.senderName}`}
          </p>
          {p.note && <p className="text-ink-600">Catatan: {p.note}</p>}
          <p className="text-xs text-ink-500">Dikirim {formatDateTime(p.createdAt)}</p>
          {p.status === 'verified' && <p className="text-emerald-800">Diterima {formatIdr(p.receivedAmountIdr ?? 0)}{p.reviewNote && ` · ${p.reviewNote}`}</p>}
          {p.status === 'rejected' && <p className="text-red-700">Alasan: {p.reviewNote}</p>}

          {canVerify && !mode && !done && (
            <div className="mt-3 flex gap-2">
              <Button size="sm" onClick={() => setMode('verify')}>
                Verifikasi
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setMode('reject')}>
                Tolak
              </Button>
            </div>
          )}
          {mode && (
            <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-[180px_1fr_auto] sm:items-end">
              {mode === 'verify' && (
                <Field label="Jumlah diterima di rekening (Rp)">
                  <Input type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} required />
                </Field>
              )}
              <Field label={mode === 'verify' ? 'Catatan (opsional)' : 'Alasan penolakan (dilihat pelanggan)'} className={mode === 'reject' ? 'sm:col-span-2' : ''}>
                <Input value={text} maxLength={500} onChange={(e) => setText(e.target.value)} required={mode === 'reject'} />
              </Field>
              <div className="flex gap-2">
                <Button type="submit" size="sm" variant={mode === 'reject' ? 'danger' : 'primary'} loading={busy}>
                  {mode === 'verify' ? 'Konfirmasi dana masuk' : 'Tolak'}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setMode(null)}>
                  Batal
                </Button>
              </div>
              {mode === 'verify' && (
                <p className="text-xs text-ink-500 sm:col-span-3">Cek mutasi rekening dulu. Verifikasi tidak bisa dibatalkan dan tercatat di buku besar.</p>
              )}
            </form>
          )}
          {done && <Alert tone="success" className="mt-3">{done}</Alert>}
          {error && <Alert tone="error" className="mt-3">{error}</Alert>}
        </div>
      </div>
    </div>
  );
}
