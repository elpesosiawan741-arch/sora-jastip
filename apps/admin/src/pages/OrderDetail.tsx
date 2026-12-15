import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { collection, doc, orderBy, query, where } from 'firebase/firestore';
import {
  Alert,
  Button,
  Card,
  Field,
  Input,
  PageLoader,
  ProductStatusBadge,
  Select,
  StatusBadge,
  TextArea,
  WhatsAppIcon,
  api,
  buttonClass,
  errorMessage,
  fb,
  useAuth,
  useCollection,
  useDocument,
} from '@sora/client';
import {
  formatDateTime,
  formatIdr,
  formatJpy,
  hasPermission,
  ORDER_STATUS_LABELS,
  ORDER_TRANSITIONS,
  PRODUCT_STATUSES,
  MANUAL_PRODUCT_MOVES,
  PRODUCT_STATUS_LABELS,
  ROLE_LABELS,
  whatsappLink,
  type OrderDoc,
  type OrderEventDoc,
  type OrderItemDoc,
  type PaymentDoc,
  type PricingSettings,
  WORKFLOW_STATUSES,
} from '@sora/shared';
import { StorageImage } from '../components/StorageImage';
import { QuotationSection } from '../components/QuotationSection';
import { PaymentCard } from '../components/PaymentCard';
import { ItemOps, PurchasesPanel, ShippingPanel } from '../components/Operations';
import { useApi } from '../useApi';
import { FinancePanel } from '../components/FinancePanel';

export function OrderDetailPage() {
  const { id = '' } = useParams();
  const { role } = useAuth();
  const order = useDocument<OrderDoc>(doc(fb().db, 'orders', id), [id]);
  const items = useCollection<OrderItemDoc>(query(collection(fb().db, 'orders', id, 'items'), orderBy('position')), [id]);
  const events = useCollection<OrderEventDoc>(query(collection(fb().db, 'orders', id, 'events'), orderBy('createdAt', 'desc')), [id]);
  const pricing = useApi<{ value: PricingSettings }>(hasPermission(role, 'pricing.read') ? '/admin/settings/pricing' : null);

  if (order.loading) return <PageLoader />;
  if (!order.data) return <Alert tone="error">{order.error ?? 'Order tidak ditemukan'}</Alert>;
  const o = order.data;
  const canEdit = hasPermission(role, 'orders.edit');

  return (
    <div className="space-y-6">
      <Link to="/orders" className="text-sm font-medium text-brand-700">
        ← Semua order
      </Link>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">
                {o.orderNo}
                {o.source === 'store' && <span className="ml-2 rounded-full bg-violet-50 px-2.5 py-1 align-middle text-xs font-semibold text-violet-700">Dari Toko</span>}
                {o.shippingMode === 'hemat' && <span className="ml-2 rounded-full bg-emerald-50 px-2.5 py-1 align-middle text-xs font-semibold text-emerald-700">Hemat (repack)</span>}
              </h1>
              <p className="mt-1 text-sm text-ink-600">
                Dibuat {formatDateTime(o.createdAt)} · status diubah {formatDateTime(o.statusUpdatedAt)}
              </p>
            </div>
            <StatusBadge status={o.status} />
          </div>
          {o.customerNotes && (
            <p className="mt-4 rounded-xl bg-ink-50 p-3 text-sm text-ink-700">
              <span className="font-medium">Catatan pelanggan:</span> {o.customerNotes}
            </p>
          )}
        </Card>
        <Card>
          <h2 className="font-semibold">Pelanggan</h2>
          <p className="mt-2 text-sm font-medium">{o.customerName}</p>
          <p className="text-sm text-ink-600">{o.customerEmail}</p>
          <p className="text-sm text-ink-600">+{o.customerWhatsapp}</p>
          <a
            href={whatsappLink(o.customerWhatsapp, `Halo ${o.customerName}, ini Sora Jastip tentang pesanan ${o.orderNo}.`)}
            target="_blank"
            rel="noopener noreferrer"
            className={`${buttonClass('whatsapp', 'sm')} mt-3`}
          >
            <WhatsAppIcon className="h-4 w-4" /> Chat pelanggan
          </a>
        </Card>
      </div>

      {hasPermission(role, 'orders.status') && <StatusChanger order={o} />}

      {(o.currentQuotationId || o.status === 'under_review') && <QuotationSection order={o} />}

      {hasPermission(role, 'payments.read') && o.currentQuotationId && <OrderPayments order={o} />}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Produk ({items.data.length})</h2>
        {items.error && <Alert tone="error">{items.error}</Alert>}
        {items.data.map((it, i) => (
          <ItemCard key={it.id} orderId={id} item={it} index={i} canEdit={canEdit} canEditPrice={o.status === 'new_request' || o.status === 'under_review'} categories={pricing.data?.value.categoryRules ?? []}>
            <ItemOps order={o} item={it} />
          </ItemCard>
        ))}
      </section>

      {hasPermission(role, 'purchases.read') && <PurchasesPanel orderId={id} items={items.data} />}

      <ShippingPanel order={o} />

      {hasPermission(role, 'reports.read') && <FinancePanel orderId={id} refundedIdr={o.refundedIdr ?? 0} />}

      <EventLog orderId={id} events={events.data} />
    </div>
  );
}

function OrderPayments({ order }: { order: OrderDoc & { id: string } }) {
  const payments = useCollection<PaymentDoc>(query(collection(fb().db, 'payments'), where('orderId', '==', order.id), orderBy('createdAt', 'desc')), [order.id]);
  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">Pembayaran</h2>
        <p className="text-sm text-ink-600">
          Terbayar {formatIdr(order.paidIdr ?? 0)} dari {formatIdr(order.dueNowIdr ?? 0)}
          {(order.overpaidIdr ?? 0) > 0 && <span className="text-amber-700"> · lebih bayar {formatIdr(order.overpaidIdr ?? 0)}</span>}
        </p>
      </div>
      {payments.error && <Alert tone="error" className="mt-3">{payments.error}</Alert>}
      {payments.data.length === 0 ? (
        <p className="mt-3 text-sm text-ink-500">Belum ada bukti pembayaran.</p>
      ) : (
        <div className="mt-3 space-y-3">
          {payments.data.map((p) => (
            <PaymentCard key={p.id} p={p} />
          ))}
        </div>
      )}
    </Card>
  );
}

function StatusChanger({ order }: { order: OrderDoc & { id: string } }) {
  // Quotation/payment statuses move through their own workflow, never via this form.
  const options = order.status === 'payment_verification' ? [] : ORDER_TRANSITIONS[order.status].filter((s) => !WORKFLOW_STATUSES.includes(s));
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const [visible, setVisible] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (options.length === 0) return null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!to) return setError('Pilih status tujuan');
    if ((to === 'cancelled' || to === 'refund_processing') && !note.trim()) return setError('Tulis alasan pembatalan/refund');
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/orders/${order.id}/status`, { body: { to, note, visibleToCustomer: visible } });
      setTo('');
      setNote('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <h2 className="font-semibold">Ubah status</h2>
      <form onSubmit={submit} className="mt-4 grid gap-4 md:grid-cols-[220px_1fr_auto] md:items-end">
        <Field label="Status berikutnya">
          <Select value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">Pilih…</option>
            {options.map((s) => (
              <option key={s} value={s}>
                {ORDER_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Catatan">
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="Opsional, wajib untuk batal/refund" />
        </Field>
        <Button type="submit" loading={busy}>
          Simpan
        </Button>
        <label className="flex items-center gap-2 text-sm text-ink-700 md:col-span-3">
          <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} className="h-4 w-4 rounded" />
          Tampilkan perubahan dan catatan ini ke pelanggan
        </label>
      </form>
      {error && <Alert tone="error" className="mt-3">{error}</Alert>}
    </Card>
  );
}

interface Preview {
  product: { rate: number; productIdr: number; markupIdr: number; markupPercent: number; minMarkupApplied: boolean; totalIdr: number; source: string };
  pricingVersion: number;
}

function ItemCard({
  orderId,
  item,
  index,
  canEdit,
  canEditPrice,
  categories,
  children,
}: {
  children?: React.ReactNode;
  canEditPrice: boolean;
  orderId: string;
  item: OrderItemDoc & { id: string };
  index: number;
  canEdit: boolean;
  categories: PricingSettings['categoryRules'];
}) {
  const { role } = useAuth();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(() => toForm(item));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);

  const set = (k: keyof ReturnType<typeof toForm>) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const original = toForm(item);
      const patch: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(form)) {
        if (v !== original[k as keyof typeof original]) patch[k] = k === 'priceJpy' ? (v === '' ? null : Number(v)) : k === 'quantity' ? Number(v) : v;
      }
      if (Object.keys(patch).length === 0) {
        setEditing(false);
        return;
      }
      await api(`/admin/orders/${orderId}/items/${item.id}`, { method: 'PATCH', body: patch });
      setEditing(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function runPreview() {
    if (item.priceJpy == null) return;
    try {
      setPreview(await api<Preview>('/admin/pricing/preview', { body: { priceJpy: item.priceJpy, quantity: item.quantity, category: item.category } }));
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Card>
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="flex gap-2">
          {item.imagePaths?.length ? (
            item.imagePaths.map((p) => <StorageImage key={p} path={p} className="h-20 w-20 rounded-lg object-cover ring-1 ring-ink-100" />)
          ) : (
            <div className="flex h-20 w-20 items-center justify-center rounded-lg bg-ink-50 text-sm text-ink-400">#{index + 1}</div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">
              #{index + 1} {item.name || <span className="text-ink-400">(nama belum diisi)</span>}
            </p>
            <ProductStatusBadge status={item.productStatus} />
          </div>
          {item.productId ? (
            <p className="mt-1 text-sm">
              <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700">Dari Toko</span>{' '}
              <Link to={`/products/${item.productId}`} className="text-brand-700 hover:underline">
                Buka produk (link sumber, foto, catatan) →
              </Link>
            </p>
          ) : (
            <>
              <a href={item.url} target="_blank" rel="noopener noreferrer nofollow" className="mt-1 block break-all text-sm text-brand-700">
                {item.url}
              </a>
              <p className="mt-1 text-xs text-ink-500">Link dibuka di tab baru. Server tidak pernah mengambil isi link ini.</p>
            </>
          )}
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
            <div><dt className="text-ink-500">Jumlah</dt><dd>{item.quantity}</dd></div>
            <div><dt className="text-ink-500">Harga</dt><dd>{item.priceJpy != null ? formatJpy(item.priceJpy) : '-'}</dd></div>
            <div><dt className="text-ink-500">Marketplace</dt><dd>{item.marketplace || '-'}</dd></div>
            <div><dt className="text-ink-500">Kategori</dt><dd>{item.category || '-'}</dd></div>
            <div><dt className="text-ink-500">Ukuran</dt><dd>{item.size || '-'}</dd></div>
            <div><dt className="text-ink-500">Warna</dt><dd>{item.color || '-'}</dd></div>
            <div className="col-span-2"><dt className="text-ink-500">Variasi</dt><dd>{item.variation || '-'}</dd></div>
          </dl>
          {item.notes && <p className="mt-2 text-sm text-ink-700">Catatan pelanggan: {item.notes}</p>}

          <div className="mt-4 flex flex-wrap gap-2">
            {canEdit && !editing && (
              <Button size="sm" variant="secondary" onClick={() => { setForm(toForm(item)); setEditing(true); }}>
                Edit produk
              </Button>
            )}
            {hasPermission(role, 'pricing.read') && item.priceJpy != null && (
              <Button size="sm" variant="ghost" onClick={runPreview}>
                Hitung harga
              </Button>
            )}
          </div>

          {preview && (
            <div className="mt-3 rounded-xl bg-brand-50 p-3 text-sm text-brand-900">
              Kurs {preview.product.rate} · produk {formatIdr(preview.product.productIdr)} · markup {preview.product.markupPercent}%
              {preview.product.minMarkupApplied && ' (minimum)'} {formatIdr(preview.product.markupIdr)} ·{' '}
              <strong>total {formatIdr(preview.product.totalIdr)}</strong>
              <span className="block text-xs text-brand-700">Belum termasuk kargo. Setting harga versi {preview.pricingVersion}.</span>
            </div>
          )}
        </div>
      </div>

      {editing && (
        <form onSubmit={save} className="mt-5 grid gap-4 border-t border-ink-100 pt-5 sm:grid-cols-2">
          <Field label="Nama produk" className="sm:col-span-2"><Input value={form.name} onChange={set('name')} maxLength={200} /></Field>
          <Field label="Link produk" className="sm:col-span-2"><Input value={form.url} onChange={set('url')} /></Field>
          <Field label="Harga satuan (JPY)"><Input type="number" min={0} value={form.priceJpy} onChange={set('priceJpy')} /></Field>
          <Field label="Jumlah"><Input type="number" min={1} max={99} value={form.quantity} onChange={set('quantity')} /></Field>
          <Field label="Kategori harga" hint="Kosong = pakai tier umum.">
            <Select value={form.category} onChange={set('category')}>
              <option value="">Umum (tier)</option>
              {categories.map((c) => <option key={c.id} value={c.category}>{c.label}</option>)}
              {form.category && !categories.some((c) => c.category === form.category) && <option value={form.category}>{form.category}</option>}
            </Select>
          </Field>
          <Field label="Marketplace / toko"><Input value={form.marketplace} onChange={set('marketplace')} maxLength={100} /></Field>
          <Field label="Ukuran"><Input value={form.size} onChange={set('size')} maxLength={100} /></Field>
          <Field label="Warna"><Input value={form.color} onChange={set('color')} maxLength={100} /></Field>
          <Field label="Variasi" className="sm:col-span-2"><Input value={form.variation} onChange={set('variation')} maxLength={200} /></Field>
          <Field label="Catatan" className="sm:col-span-2"><TextArea value={form.notes} onChange={set('notes')} maxLength={1000} /></Field>
          <Field label="Status produk">
            <Select value={form.productStatus} onChange={set('productStatus')}>
              {PRODUCT_STATUSES.filter(
                (s) =>
                  s === item.productStatus ||
                  (MANUAL_PRODUCT_MOVES[item.productStatus] ?? []).includes(s) ||
                  (canEditPrice && ((item.productStatus === 'waiting_for_purchase' && s === 'cancelled') || (item.productStatus === 'cancelled' && s === 'waiting_for_purchase'))),
              ).map((s) => <option key={s} value={s}>{PRODUCT_STATUS_LABELS[s]}</option>)}
            </Select>
          </Field>
          <div className="flex items-end gap-2">
            <Button type="submit" loading={busy}>Simpan</Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Batal</Button>
          </div>
        </form>
      )}
      {error && <Alert tone="error" className="mt-3">{error}</Alert>}
      {children}
    </Card>
  );
}

function toForm(item: OrderItemDoc) {
  return {
    name: item.name ?? '',
    url: item.url,
    priceJpy: item.priceJpy == null ? '' : String(item.priceJpy),
    quantity: String(item.quantity),
    category: item.category ?? '',
    marketplace: item.marketplace ?? '',
    size: item.size ?? '',
    color: item.color ?? '',
    variation: item.variation ?? '',
    notes: item.notes ?? '',
    productStatus: item.productStatus,
  };
}

const EVENT_LABELS: Partial<Record<OrderEventDoc['type'], string>> = {
  quotation_sent: 'Penawaran dikirim',
  quotation_accepted: 'Penawaran disetujui',
  quotation_returned: 'Penawaran ditolak/kedaluwarsa',
  payment_submitted: 'Bukti bayar masuk',
  payment_verified: 'Pembayaran diverifikasi',
  payment_rejected: 'Pembayaran ditolak',
  item_purchased: 'Produk dibeli',
  item_cancelled: 'Produk dibatalkan',
  item_received: 'Produk tiba di gudang',
  item_inspected: 'Inspeksi lolos',
  item_issue: 'Masalah ditemukan',
  item_issue_resolved: 'Keputusan masalah',
  order_weighed: 'Paket ditimbang',
  extra_charge_accepted: 'Tagihan tambahan disetujui',
  extra_charge_rejected: 'Tagihan tambahan ditolak',
  extra_charge_waived: 'Tagihan tambahan dihapus',
  shipment_update: 'Update pengiriman',
  courier_updated: 'Kurir diperbarui',
};

function EventLog({ orderId, events }: { orderId: string; events: (OrderEventDoc & { id: string })[] }) {
  const [note, setNote] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!note.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/orders/${orderId}/notes`, { body: { note, visibleToCustomer: visible } });
      setNote('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <h2 className="font-semibold">Log aktivitas</h2>
      <form onSubmit={add} className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Tambah catatan…" maxLength={1000} />
        <label className="flex items-center gap-2 whitespace-nowrap text-sm text-ink-700">
          <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} className="h-4 w-4 rounded" />
          Terlihat pelanggan
        </label>
        <Button type="submit" size="sm" loading={busy}>Tambah</Button>
      </form>
      {error && <Alert tone="error" className="mt-3">{error}</Alert>}
      <ol className="mt-5 space-y-4">
        {events.map((ev) => (
          <li key={ev.id} className="flex gap-3 text-sm">
            <span className={`mt-1.5 h-2 w-2 flex-none rounded-full ${ev.visibleToCustomer ? 'bg-brand-600' : 'bg-ink-300'}`} />
            <div>
              <p className="font-medium text-ink-900">
                {ev.type === 'created' && 'Order dibuat'}
                {ev.type === 'status_changed' && `${ev.from ? ORDER_STATUS_LABELS[ev.from] : ''} → ${ev.to ? ORDER_STATUS_LABELS[ev.to] : ''}`}
                {ev.type === 'item_updated' && 'Produk diperbarui'}
                {ev.type === 'note' && 'Catatan'}
                {EVENT_LABELS[ev.type] && `${EVENT_LABELS[ev.type]}${ev.to ? ` → ${ORDER_STATUS_LABELS[ev.to]}` : ''}`}
                {!ev.visibleToCustomer && <span className="ml-2 rounded bg-ink-100 px-1.5 py-0.5 text-xs font-normal text-ink-600">internal</span>}
              </p>
              {ev.note && <p className="text-ink-700">{ev.note}</p>}
              <p className="text-xs text-ink-500">
                {formatDateTime(ev.createdAt)} · {ev.actorName} ({ROLE_LABELS[ev.actorRole] ?? ev.actorRole})
              </p>
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}
