import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { collection, doc, orderBy, query, where } from 'firebase/firestore';
import {
  Alert,
  Button,
  Card,
  PageLoader,
  ProductStatusBadge,
  StatusBadge,
  WhatsAppIcon,
  api,
  buttonClass,
  cx,
  errorMessage,
  fb,
  useAuth,
  useCollection,
  useDocument,
} from '@sora/client';
import {
  CUSTOMER_CANCELLABLE,
  ORDER_STATUS_LABELS,
  ISSUE_DECISION_LABELS,
  formatDateTime,
  formatIdr,
  formatJpy,
  whatsappLink,
  type OrderDoc,
  type OrderEventDoc,
  type OrderItemDoc,
} from '@sora/shared';
import { StorageImage } from '../components/StorageImage';
import { usePublicSettings } from '../usePublicSettings';
import { QuotationPanel } from '../components/QuotationPanel';

interface RefundView {
  id: string;
  amountIdr: number;
  reason: string;
  paidAt: string;
  bankName?: string;
  accountNumber?: string;
  proofPath?: string;
}

const EVENT_LABELS: Partial<Record<OrderEventDoc['type'], string>> = {
  payment_submitted: 'Bukti bayar dikirim',
  payment_verified: 'Pembayaran diterima',
  payment_rejected: 'Pembayaran perlu dicek ulang',
  item_purchased: 'Produk dibeli',
  item_cancelled: 'Produk dibatalkan',
  item_received: 'Tiba di gudang Jepang',
  item_inspected: 'Lolos inspeksi',
  item_issue: 'Ada masalah pada produk',
  item_issue_resolved: 'Keputusan produk bermasalah',
  order_weighed: 'Paket ditimbang',
  extra_charge_accepted: 'Tagihan tambahan disetujui',
  extra_charge_rejected: 'Tagihan tambahan ditolak',
  extra_charge_waived: 'Tagihan tambahan dihapuskan',
  shipment_update: 'Update pengiriman',
  courier_updated: 'Info kurir diperbarui',
  refund_paid: 'Dana dikembalikan',
  note: 'Catatan',
};

/** Customer-facing progress milestones (subset of statuses). */
const MILESTONES = [
  { label: 'Request', statuses: ['new_request', 'under_review'] },
  { label: 'Penawaran', statuses: ['quotation_sent', 'awaiting_payment'] },
  { label: 'Pembayaran', statuses: ['payment_verification', 'payment_confirmed'] },
  { label: 'Pembelian', statuses: ['purchasing', 'purchased'] },
  { label: 'Gudang Jepang', statuses: ['arrived_jp_warehouse', 'inspection', 'ready_for_shipping'] },
  { label: 'Pengiriman', statuses: ['in_transit_id', 'arrived_id', 'ready_for_delivery'] },
  { label: 'Diterima', statuses: ['delivered', 'completed'] },
];

export function OrderDetailPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const settings = usePublicSettings();
  const [cancelBusy, setCancelBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const order = useDocument<OrderDoc>(doc(fb().db, 'orders', id), [id]);
  const items = useCollection<OrderItemDoc>(
    user ? query(collection(fb().db, 'orders', id, 'items'), where('customerId', '==', user.uid), orderBy('position')) : null,
    [id, user?.uid],
  );
  const events = useCollection<OrderEventDoc>(
    user
      ? query(
          collection(fb().db, 'orders', id, 'events'),
          where('customerId', '==', user.uid),
          where('visibleToCustomer', '==', true),
          orderBy('createdAt', 'desc'),
        )
      : null,
    [id, user?.uid],
  );
  const refunds = useCollection<RefundView>(
    user ? query(collection(fb().db, 'refunds'), where('customerId', '==', user.uid), where('orderId', '==', id)) : null,
    [id, user?.uid],
  );

  if (order.loading) return <PageLoader />;
  if (order.error || !order.data) {
    return (
      <div className="space-y-4">
        <Alert tone="error">{order.error ?? 'Pesanan tidak ditemukan'}</Alert>
        <Link to="/akun/pesanan" className="text-sm font-medium text-ink-700 hover:underline">
          ← Kembali ke daftar pesanan
        </Link>
      </div>
    );
  }
  const o = order.data;
  const terminal = o.status === 'cancelled' || o.status === 'refund_processing';
  const currentMilestone = MILESTONES.findIndex((m) => m.statuses.includes(o.status));
  const canCancel = CUSTOMER_CANCELLABLE.includes(o.status) || (o.source === 'store' && o.status === 'awaiting_payment');
  const wa = settings?.whatsappNumber
    ? whatsappLink(settings.whatsappNumber, `Halo Sora Jastip, saya mau tanya tentang pesanan ${o.orderNo}.`)
    : null;

  async function cancel() {
    if (!window.confirm(o.source === 'store' ? 'Batalkan pesanan ini?' : 'Batalkan request ini?')) return;
    setActionError(null);
    setCancelBusy(true);
    try {
      await api(`/orders/${id}/cancel`, { body: {} });
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setCancelBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Link to="/akun/pesanan" className="inline-block text-sm font-medium text-ink-700 hover:underline">
        ← Semua pesanan
      </Link>

      {params.get('baru') && o.status === 'new_request' && (
        <Alert tone="success">
          Request {o.orderNo} terkirim. Kami akan meninjau produk Anda dan mengirim penawaran ke halaman ini. Kabar juga kami kirim lewat WhatsApp.
        </Alert>
      )}
      {params.get('baru') === 'toko' && o.status === 'awaiting_payment' && (
        <Alert tone="success">
          Pesanan {o.orderNo} dibuat. Silakan transfer sesuai total di bawah lalu unggah bukti bayar. Barang kami beli setelah pembayaran terverifikasi.
        </Alert>
      )}

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-ink-500">Nomor pesanan</p>
            <h1 className="text-3xl font-bold leading-tight tabular-nums text-ink-900 sm:text-4xl">{o.orderNo}</h1>
            <p className="mt-1 text-sm text-ink-600">Dibuat {formatDateTime(o.createdAt)}</p>
          </div>
          <StatusBadge status={o.status} />
        </div>

        {!terminal && (
          <ol className="mt-8 grid grid-cols-7" aria-label="Progres pesanan">
            {MILESTONES.map((m, i) => {
              const done = i < currentMilestone;
              const now = i === currentMilestone;
              return (
                <li key={m.label} className="relative text-center" aria-current={now ? 'step' : undefined}>
                  {i > 0 && (
                    <span
                      className={cx('absolute right-1/2 top-2 w-full -translate-y-1/2 border-t-[3px]', done || now ? 'border-shu-500' : 'border-dotted border-ink-300')}
                      aria-hidden="true"
                    />
                  )}
                  <span
                    className={cx(
                      'relative z-10 mx-auto block h-4 w-4 rounded-full border-[3px]',
                      done ? 'border-shu-500 bg-shu-500' : now ? 'border-shu-500 bg-white ring-4 ring-shu-50' : 'border-ink-300 bg-white',
                    )}
                    aria-hidden="true"
                  />
                  <span className={cx('mt-2.5 text-[13px] max-sm:sr-only sm:block', now ? 'font-bold text-ink-900' : done ? 'text-ink-800' : 'text-ink-600')}>{m.label}</span>
                </li>
              );
            })}
          </ol>
        )}
        {!terminal && currentMilestone >= 0 && (
          <p className="mt-3 text-sm text-ink-700 sm:hidden">
            Tahap {currentMilestone + 1} dari {MILESTONES.length}: <strong>{MILESTONES[currentMilestone]!.label}</strong>
          </p>
        )}

        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          {wa && (
            <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonClass('whatsapp')}>
              <WhatsAppIcon className="h-4 w-4" /> Tanya soal pesanan ini
            </a>
          )}
          {canCancel && (
            <Button variant="secondary" onClick={cancel} loading={cancelBusy}>
              {o.source === 'store' ? 'Batalkan pesanan' : 'Batalkan request'}
            </Button>
          )}
        </div>
        {actionError && <Alert tone="error" className="mt-3">{actionError}</Alert>}
      </Card>

      {(o.status === 'new_request' || o.status === 'under_review') && (
        <Alert>Penawaran harga akan muncul di sini setelah tim kami selesai meninjau produk Anda.</Alert>
      )}

      {(o.courier || o.cargoActual || (o.creditIdr ?? 0) > 0) && (
        <Card className="space-y-2 text-sm">
          <h2 className="text-xl font-bold text-ink-900">Pengiriman</h2>
          {o.courier && (
            <p>
              Dikirim lewat <strong>{o.courier.courier}</strong>
              {o.courier.trackingNo && (
                <>
                  , nomor resi <strong className="select-all">{o.courier.trackingNo}</strong>
                </>
              )}
              .
            </p>
          )}
          {o.cargoActual && (
            <p className="text-ink-700">
              Berat paket: {o.cargoActual.weightKg} kg (ditagih {o.cargoActual.chargeableKg} kg).
              {o.cargoActual.outcome === 'within_tolerance' && ' Sesuai estimasi, tidak ada biaya tambahan.'}
            </p>
          )}
          {(o.creditIdr ?? 0) > 0 && (
            <p className="text-ink-700">
              Dana yang akan dikembalikan ke Anda: <strong>{formatIdr(o.creditIdr ?? 0)}</strong>. Admin akan menghubungi Anda untuk proses pengembaliannya.
            </p>
          )}
        </Card>
      )}

      {refunds.data.length > 0 && (
        <Card className="space-y-2 text-sm">
          <h2 className="text-xl font-bold text-ink-900">Pengembalian dana</h2>
          <ul className="divide-y divide-ink-100">
            {refunds.data.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-2">
                <div>
                  <p>
                    <strong>{formatIdr(r.amountIdr)}</strong> ditransfer {formatDateTime(r.paidAt)}
                    {r.bankName && ` ke ${r.bankName}`}
                    {r.accountNumber && ` ${r.accountNumber}`}
                  </p>
                  <p className="text-ink-600">{r.reason}</p>
                </div>
                {r.proofPath && <StorageImage path={r.proofPath} className="h-16 w-16 rounded object-cover" />}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {o.currentQuotationId && <QuotationPanel order={o} />}

      <section>
        <h2 className="mb-4 text-2xl font-bold text-ink-900">Produk ({o.itemCount})</h2>
        {items.error && <Alert tone="error">{items.error}</Alert>}
        <ul className="space-y-3">
          {items.data.map((it, i) => (
            <li key={it.id} className="rounded-xl bg-white p-4 sm:p-5">
              <div className="flex gap-4">
                {it.imagePaths?.[0] ? (
                  <StorageImage path={it.imagePaths[0]} className="h-16 w-16 flex-none rounded-lg object-cover" />
                ) : (
                  <div className="flex h-16 w-16 flex-none items-center justify-center rounded-lg bg-washi text-xs text-ink-600">#{i + 1}</div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="font-medium text-ink-900">{it.name || `Produk ${i + 1}`}</p>
                    {o.status !== 'new_request' && o.status !== 'under_review' && <ProductStatusBadge status={it.productStatus} />}
                  </div>
                  {it.productId ? (
                    <Link to={`/toko/${it.productId}`} className="mt-0.5 block truncate text-sm text-ink-700 underline underline-offset-2">
                      Lihat di Toko
                    </Link>
                  ) : (
                    <a href={it.url} target="_blank" rel="noopener noreferrer nofollow" className="mt-0.5 block truncate text-sm text-ink-700 underline underline-offset-2">
                      {it.marketplace || it.url}
                    </a>
                  )}
                  <p className="mt-1 text-sm text-ink-600">
                    Jumlah {it.quantity}
                    {it.size && ` · Ukuran ${it.size}`}
                    {it.color && ` · Warna ${it.color}`}
                    {it.variation && ` · ${it.variation}`}
                    {it.priceJpy != null && !it.productId && ` · ${formatJpy(it.priceJpy)}`}
                  </p>
                  {it.notes && <p className="mt-1 text-sm text-ink-500">Catatan: {it.notes}</p>}
                  {it.cancelReason && <p className="mt-1 text-sm text-red-700">{it.cancelReason}</p>}
                  {it.inspection?.result === 'issue' && (
                    <p className="mt-1 text-sm text-amber-800">
                      Hasil inspeksi: {it.inspection.note}
                      {it.issueResolution ? ` · Keputusan: ${ISSUE_DECISION_LABELS[it.issueResolution.decision]}` : ' · Admin akan menghubungi Anda lewat WhatsApp.'}
                    </p>
                  )}
                  {it.inspection?.result === 'ok' && <p className="mt-1 text-sm text-emerald-800">Lolos inspeksi</p>}
                  {it.photoPaths && it.photoPaths.length > 0 && (
                    <div className="mt-2">
                      <p className="text-xs text-ink-500">Foto dari gudang Jepang</p>
                      <div className="mt-1 flex flex-wrap gap-2">
                        {it.photoPaths.map((p) => (
                          <StorageImage key={p} path={p} className="h-20 w-20 rounded-lg object-cover ring-1 ring-ink-100" />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-ink-900">Riwayat</h2>
        <Card>
          {events.data.length === 0 ? (
            <p className="text-sm text-ink-500">Belum ada riwayat.</p>
          ) : (
            <ol>
              {events.data.map((ev, i) => (
                <li key={ev.id} className="relative flex gap-4 pb-6 last:pb-0">
                  {i < events.data.length - 1 && <span className="absolute bottom-0 left-[5px] top-4 w-0.5 bg-washi-200" aria-hidden="true" />}
                  <span className={cx('mt-1 h-3 w-3 flex-none rounded-full', i === 0 ? 'bg-shu-500' : 'bg-ink-300')} aria-hidden="true" />
                  <div>
                    <p className="font-semibold text-ink-900">
                      {ev.type === 'created' ? 'Request dibuat' : ev.to ? ORDER_STATUS_LABELS[ev.to] : (EVENT_LABELS[ev.type] ?? 'Catatan')}
                    </p>
                    {ev.note && <p className="text-sm text-ink-600">{ev.note}</p>}
                    <p className="text-xs text-ink-500">{formatDateTime(ev.createdAt)}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </section>
    </div>
  );
}
