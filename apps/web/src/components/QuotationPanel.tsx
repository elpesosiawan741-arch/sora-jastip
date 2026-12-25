import { useEffect, useState, type FormEvent } from 'react';
import { collection, orderBy, query, where } from 'firebase/firestore';
import { ref, uploadBytes } from 'firebase/storage';
import { StorageImage } from './StorageImage';
import { Alert, Button, Card, Field, Input, Select, TextArea, api, cx, errorMessage, fb, useAuth, useCollection } from '@sora/client';
import {
  PAYMENT_STATUS_LABELS,
  formatDateTime,
  formatIdr,
  formatJpy,
  type OrderDoc,
  type PaymentDoc,
  type QuotationDoc,
  type ShippingMode,
  describeCargoWeight,
} from '@sora/shared';

const MAX_PROOF_MB = 5;

function Row({ label, value, sub, strong }: { label: string; value: string; sub?: string; strong?: boolean }) {
  return (
    <div className={cx('flex justify-between gap-4 py-2', strong ? 'items-baseline pt-4 text-base font-bold' : 'items-start')}>
      <div>
        <p className={strong ? 'text-ink-900' : 'text-ink-700'}>{label}</p>
        {sub && <p className="text-xs text-ink-500">{sub}</p>}
      </div>
      <p className={cx('whitespace-nowrap tabular-nums text-ink-900', strong && 'font-serif text-2xl sm:text-3xl')}>{value}</p>
    </div>
  );
}

export function QuotationBreakdown({ q }: { q: QuotationDoc }) {
  // shop orders: the shopper saw rupiah prices only, so no yen amounts here
  const store = (q as QuotationDoc & { source?: string }).source === 'store';
  return (
    <div className="divide-y divide-ink-100 text-sm">
      {q.lines.map((l) => (
        <Row
          key={l.itemId}
          label={l.name}
          sub={store ? `${l.quantity} barang · harga barang dan jasa, tanpa ongkir` : `${l.quantity} × ${formatJpy(l.priceJpy)} · termasuk biaya jasa`}
          value={formatIdr(l.lineTotalIdr)}
        />
      ))}
      {q.extras.map((e, i) => (
        <Row key={i} label={e.label} sub={store ? undefined : formatJpy(e.amountJpy)} value={formatIdr(e.amountIdr)} />
      ))}
      {q.cargo && (
        <Row
          label="Ongkir Jepang → Indonesia (all-in)"
          sub={describeCargoWeight(q.cargo, `${formatIdr(q.cargo.tariffPerKg)}/kg`).summary}
          value={formatIdr(q.cargo.amountIdr)}
        />
      )}
      {q.cargo && describeCargoWeight(q.cargo).note && (
        <p className="my-2 rounded-lg bg-washi px-3 py-2 text-xs text-ink-700">{describeCargoWeight(q.cargo).note}</p>
      )}
      {!!q.cargo?.repackFeeIdr && <Row label="Biaya repack" value={formatIdr(q.cargo.repackFeeIdr)} />}
      {q.serviceCharge && <Row label={q.serviceCharge.label} value={formatIdr(q.serviceCharge.amountIdr)} />}
      {q.adjustmentIdr !== 0 && <Row label={q.adjustmentIdr < 0 ? 'Potongan harga' : 'Penyesuaian'} value={formatIdr(q.adjustmentIdr)} />}
      <Row label="Total" value={formatIdr(q.totals.totalIdr)} strong />
      {q.totals.dueLaterIdr > 0 && (
        <>
          <Row label="Dibayar sekarang" value={formatIdr(q.totals.dueNowIdr)} />
          <Row label="Dibayar setelah barang ditimbang" value={formatIdr(q.totals.dueLaterIdr)} />
        </>
      )}
    </div>
  );
}

export function QuotationPanel({ order }: { order: OrderDoc }) {
  const { user } = useAuth();
  const quotes = useCollection<QuotationDoc>(
    user ? query(collection(fb().db, 'quotations'), where('customerId', '==', user.uid), where('orderId', '==', order.id), orderBy('version', 'desc')) : null,
    [order.id, user?.uid],
  );
  const payments = useCollection<PaymentDoc>(
    user ? query(collection(fb().db, 'payments'), where('customerId', '==', user.uid), where('orderId', '==', order.id), orderBy('createdAt', 'desc')) : null,
    [order.id, user?.uid],
  );
  const current = quotes.data.find((q) => q.id === order.currentQuotationId);
  if (quotes.error) return <Alert tone="error">{quotes.error}</Alert>;
  if (!current) return null;

  const orderPayments = payments.data.filter((p) => (p.purpose ?? 'order') === 'order');
  const extraPayments = payments.data.filter((p) => p.purpose === 'extra_charge');
  const x = order.extraCharge;
  return (
    <div className="space-y-4">
      <QuotationCard order={order} q={current} />
      {(order.status === 'awaiting_payment' || order.status === 'payment_verification' || orderPayments.length > 0) && current.status === 'accepted' && (
        <PaymentSection
          order={order}
          q={current}
          payments={orderPayments}
          purpose="order"
          title="Pembayaran"
          remaining={Math.max(0, (order.dueNowIdr ?? current.totals.dueNowIdr) - (order.paidIdr ?? 0))}
          partlyPaid={(order.paidIdr ?? 0) > 0}
          canSubmit={order.status === 'awaiting_payment'}
          pending={order.status === 'payment_verification'}
        />
      )}
      {x && x.status !== 'waived' && <ExtraChargeCard order={order} />}
      {x && ['awaiting_payment', 'payment_verification', 'paid'].includes(x.status) && current.status === 'accepted' && (
        <PaymentSection
          order={order}
          q={current}
          payments={extraPayments}
          purpose="extra_charge"
          title="Pembayaran tagihan tambahan"
          remaining={Math.max(0, x.amountIdr - x.paidIdr)}
          partlyPaid={x.paidIdr > 0}
          canSubmit={x.status === 'awaiting_payment'}
          pending={x.status === 'payment_verification'}
        />
      )}
    </div>
  );
}

function QuotationCard({ order, q }: { order: OrderDoc; q: QuotationDoc }) {
  const [busy, setBusy] = useState<'accept' | 'reject' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const open = q.status === 'sent' && order.status === 'quotation_sent';
  const expired = open && new Date(q.expiresAt).getTime() < Date.now();
  const offersHemat = open && !!q.hematOption;
  const [mode, setMode] = useState<ShippingMode>('hemat');
  // While choosing, the breakdown shows the option picked; once accepted the stored figures are already the chosen ones.
  const shown: QuotationDoc = offersHemat && mode === 'hemat' ? { ...q, cargo: q.hematOption!.cargo, totals: q.hematOption!.totals } : q;

  async function decide(kind: 'accept' | 'reject') {
    setError(null);
    setBusy(kind);
    try {
      await api(`/orders/${order.id}/quotations/${q.id}/${kind}`, {
        body: kind === 'reject' ? { reason } : { shippingMode: offersHemat ? mode : 'langsung' },
      });
      setRejecting(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-ink-900">
            {order.source === 'store' ? 'Rincian tagihan' : `Penawaran harga${q.version > 1 ? ` (revisi ${q.version - 1})` : ''}`}
          </h2>
          {open && <p className="text-sm text-ink-600">Berlaku sampai {formatDateTime(q.expiresAt)}</p>}
        </div>
        {!open && order.source !== 'store' && (
          <span className="rounded-full bg-ink-100 px-3 py-1 text-xs font-medium text-ink-700">
            {q.status === 'accepted' ? 'Disetujui' : q.status === 'rejected' ? 'Ditolak' : q.status === 'expired' ? 'Kedaluwarsa' : 'Tidak berlaku'}
          </span>
        )}
      </div>
      {q.customerMessage && <p className="mt-3 rounded-xl bg-kinari px-4 py-3 text-sm text-ink-900">{q.customerMessage}</p>}
      {order.source === 'store' && (
        <p className="mt-3 text-xs text-ink-600">
          Di tagihan, ongkir kargo digabung untuk seluruh pesanan sesuai total berat, jadi harga per barang tampil tanpa ongkir. Totalnya sama dengan di keranjang.
        </p>
      )}
      {offersHemat && (
        <fieldset className="mt-4">
          <legend className="text-sm font-semibold text-ink-900">Pilih cara kirim</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <ShippingChoice
              selected={mode === 'hemat'}
              onSelect={() => setMode('hemat')}
              title="Hemat"
              eta={q.hematOption!.cargo.etaText}
              total={q.hematOption!.totals.totalIdr}
              note="Barang dikeluarkan dari kardus toko dan dikemas ulang dengan rapat. Ongkir dihitung dari berat asli."
            />
            <ShippingChoice
              selected={mode === 'langsung'}
              onSelect={() => setMode('langsung')}
              title="Langsung"
              eta={q.cargo?.etaText}
              total={q.totals.totalIdr}
              note="Dikirim apa adanya dengan kardus toko, lebih cepat. Ongkir memakai berat volume bila kardusnya besar."
            />
          </div>
        </fieldset>
      )}
      {!open && q.shippingMode === 'hemat' && <p className="mt-3 text-sm text-ink-700">Cara kirim: <strong>Hemat</strong> (repack)</p>}
      <div className="mt-4">
        <QuotationBreakdown q={shown} />
      </div>
      <p className="mt-3 text-xs text-ink-500">
        Ongkir dihitung dari estimasi berat. Jika berat aktual saat ditimbang berbeda lebih dari batas toleransi, selisihnya akan kami infokan.
      </p>
      {open && !expired && (
        <div className="mt-5 space-y-3">
          {!rejecting ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button onClick={() => decide('accept')} loading={busy === 'accept'} disabled={!!busy}>
                {offersHemat ? `Setujui (${mode === 'hemat' ? 'Hemat' : 'Langsung'}) & lanjut bayar` : 'Setujui & lanjut bayar'}
              </Button>
              <Button variant="secondary" onClick={() => setRejecting(true)} disabled={!!busy}>
                Tolak penawaran
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <Field label="Alasan (opsional)" hint="Misalnya: harga terlalu tinggi, mau ganti ukuran">
                <TextArea rows={2} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
              </Field>
              <div className="flex gap-2">
                <Button variant="danger" onClick={() => decide('reject')} loading={busy === 'reject'}>
                  Kirim penolakan
                </Button>
                <Button variant="ghost" onClick={() => setRejecting(false)}>
                  Batal
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
      {expired && <Alert tone="warning" className="mt-4">Penawaran ini sudah lewat batas waktu. Hubungi admin untuk penawaran baru.</Alert>}
      {error && <Alert tone="error" className="mt-3">{error}</Alert>}
    </Card>
  );
}

function ShippingChoice(props: { selected: boolean; onSelect: () => void; title: string; eta?: string; total: number; note: string }) {
  return (
    <button
      type="button"
      onClick={props.onSelect}
      aria-pressed={props.selected}
      className={cx(
        'rounded-xl border-[1.5px] p-4 text-left transition',
        props.selected ? 'border-ink-900 bg-ink-900 text-white' : 'border-field bg-white text-ink-900 hover:border-ink-900',
      )}
    >
      <span className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">{props.title}</span>
        {props.eta && <span className="text-[13px]">{props.eta}</span>}
      </span>
      <span className="mt-1 block text-lg font-bold tabular-nums">{formatIdr(props.total)}</span>
      <span className="mt-1 block text-[13px] leading-relaxed">{props.note}</span>
    </button>
  );
}

interface PaymentSectionProps {
  order: OrderDoc;
  q: QuotationDoc;
  payments: (PaymentDoc & { id: string })[];
  purpose: 'order' | 'extra_charge';
  title: string;
  remaining: number;
  partlyPaid: boolean;
  canSubmit: boolean;
  pending: boolean;
}

function PaymentSection({ order, q, payments, purpose, title, remaining, partlyPaid, canSubmit, pending }: PaymentSectionProps) {
  const { user } = useAuth();
  const [methodId, setMethodId] = useState(q.paymentMethods[0]?.id ?? '');
  const [amount, setAmount] = useState(String(remaining));
  const [paidAt, setPaidAt] = useState(() => localNow());
  const [senderName, setSenderName] = useState('');
  const [note, setNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // After a partial payment is verified, prefill the new remainder.
  useEffect(() => setAmount(String(remaining)), [remaining]);
  const method = q.paymentMethods.find((m) => m.id === methodId);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    if (!file) return setError('Unggah foto atau PDF bukti transfer');
    if (!(file.type.startsWith('image/') || file.type === 'application/pdf')) return setError('Bukti harus berupa gambar atau PDF');
    if (file.size > MAX_PROOF_MB * 1024 * 1024) return setError(`Ukuran file maksimal ${MAX_PROOF_MB} MB`);
    setError(null);
    setBusy(true);
    try {
      const ext = file.type === 'application/pdf' ? 'pdf' : (file.name.split('.').pop() ?? 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg';
      const proofPath = `payments/${user.uid}/${crypto.randomUUID().replace(/-/g, '')}.${ext}`;
      await uploadBytes(ref(fb().storage, proofPath), file, { contentType: file.type });
      await api(`/orders/${order.id}/payments`, {
        body: { purpose, quotationId: q.id, methodId, amountIdr: Number(amount), paidAt: new Date(paidAt).toISOString(), proofPath, senderName, note },
      });
      setFile(null);
      setNote('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <h2 className="text-xl font-bold text-ink-900">{title}</h2>
      {pending && (
        <Alert className="mt-3">Bukti bayar sudah kami terima dan sedang dicek oleh tim keuangan. Kami kabari setelah terverifikasi.</Alert>
      )}
      {canSubmit && (
        <>
          <p className="mt-1 text-sm text-ink-700">
            {partlyPaid ? 'Sisa yang perlu dibayar' : 'Total yang perlu dibayar'}: <strong>{formatIdr(remaining)}</strong>
          </p>
          <form onSubmit={submit} className="mt-4 space-y-4">
            <Field label="Metode pembayaran" required>
              <Select value={methodId} onChange={(e) => setMethodId(e.target.value)}>
                {q.paymentMethods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </Field>
            {method && (
              <div className="rounded-xl bg-kinari px-4 py-3 text-sm">
                {method.accountNumber && (
                  <p>
                    <span className="text-ink-600">No. rekening/akun:</span> <strong className="select-all">{method.accountNumber}</strong>
                  </p>
                )}
                {method.accountName && (
                  <p>
                    <span className="text-ink-600">Atas nama:</span> {method.accountName}
                  </p>
                )}
                {method.instructions && <p className="mt-1 whitespace-pre-line text-ink-700">{method.instructions}</p>}
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Jumlah yang ditransfer (Rp)" required>
                <Input type="number" inputMode="numeric" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} required />
              </Field>
              <Field label="Waktu transfer" required>
                <Input type="datetime-local" value={paidAt} max={localNow()} onChange={(e) => setPaidAt(e.target.value)} required />
              </Field>
            </div>
            <Field label="Nama pengirim di rekening" hint="Membantu kami mencocokkan transfer">
              <Input value={senderName} maxLength={100} onChange={(e) => setSenderName(e.target.value)} />
            </Field>
            <Field label="Bukti transfer" required hint={`Foto/screenshot atau PDF, maks ${MAX_PROOF_MB} MB`}>
              <Input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </Field>
            <Field label="Catatan (opsional)">
              <TextArea rows={2} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
            </Field>
            {error && <Alert tone="error">{error}</Alert>}
            <Button type="submit" loading={busy}>
              Kirim bukti pembayaran
            </Button>
          </form>
        </>
      )}
      {payments.length > 0 && (
        <div className="mt-5">
          <h3 className="text-sm font-semibold text-ink-800">Riwayat pembayaran</h3>
          <ul className="mt-2 divide-y divide-ink-100 text-sm">
            {payments.map((p) => (
              <li key={p.id} className="flex items-start justify-between gap-3 py-2">
                <div>
                  <p>
                    {formatIdr(p.amountIdr)} · {p.methodLabel}
                  </p>
                  <p className="text-xs text-ink-500">{formatDateTime(p.createdAt)}</p>
                  {p.status === 'rejected' && p.reviewNote && <p className="text-xs text-red-700">Alasan: {p.reviewNote}</p>}
                </div>
                <span
                  className={cx(
                    'rounded-full px-2.5 py-0.5 text-xs font-medium',
                    p.status === 'verified' ? 'bg-emerald-50 text-emerald-800' : p.status === 'rejected' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900',
                  )}
                >
                  {PAYMENT_STATUS_LABELS[p.status]}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function ExtraChargeCard({ order }: { order: OrderDoc }) {
  const x = order.extraCharge!;
  const c = order.cargoActual;
  const [busy, setBusy] = useState<'accept' | 'reject' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');

  async function decide(kind: 'accept' | 'reject') {
    setBusy(kind);
    setError(null);
    try {
      await api(`/orders/${order.id}/extra-charge/${kind}`, { body: kind === 'reject' ? { reason } : {} });
      setRejecting(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <h2 className="text-xl font-bold text-ink-900">Tagihan tambahan ongkir kargo</h2>
      {c && (
        <p className="mt-2 text-sm text-ink-700">
          Paket Anda ditimbang {c.chargeableKg} kg tertagih (estimasi di penawaran lebih ringan). Ongkir kargo menjadi {formatIdr(c.amountIdr)} dari estimasi{' '}
          {formatIdr(c.quotedIdr)}.
        </p>
      )}
      <p className="mt-3 text-base">
        Tambahan: <strong>{formatIdr(x.amountIdr)}</strong>
      </p>
      {c && c.photoPaths.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {c.photoPaths.map((p) => (
            <StorageImage key={p} path={p} className="h-20 w-20 rounded-lg object-cover ring-1 ring-ink-100" />
          ))}
        </div>
      )}
      {x.status === 'pending_approval' && !rejecting && (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <Button onClick={() => decide('accept')} loading={busy === 'accept'} disabled={!!busy}>Setujui & bayar</Button>
          <Button variant="secondary" onClick={() => setRejecting(true)} disabled={!!busy}>Tolak</Button>
        </div>
      )}
      {rejecting && (
        <div className="mt-4 space-y-3">
          <Field label="Alasan (opsional)">
            <TextArea rows={2} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <div className="flex gap-2">
            <Button variant="danger" onClick={() => decide('reject')} loading={busy === 'reject'}>Kirim penolakan</Button>
            <Button variant="ghost" onClick={() => setRejecting(false)}>Batal</Button>
          </div>
        </div>
      )}
      {x.status === 'rejected' && <Alert tone="warning" className="mt-3">Anda menolak tagihan ini. Admin akan menghubungi Anda lewat WhatsApp untuk solusinya. Paket belum bisa dikirim.</Alert>}
      {x.status === 'paid' && <Alert tone="success" className="mt-3">Tagihan tambahan sudah lunas.</Alert>}
      {error && <Alert tone="error" className="mt-3">{error}</Alert>}
    </Card>
  );
}

function localNow() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}
