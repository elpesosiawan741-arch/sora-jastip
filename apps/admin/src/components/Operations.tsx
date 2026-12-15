import { useState, type FormEvent, type ReactNode } from 'react';
import { ref, uploadBytes } from 'firebase/storage';
import { Alert, Button, Card, Field, Input, Select, TextArea, api, errorMessage, fb, useAuth } from '@sora/client';
import {
  ISSUE_DECISIONS,
  ISSUE_DECISION_LABELS,
  formatDateTime,
  formatIdr,
  formatJpy,
  hasPermission,
  type OrderDoc,
  type OrderItemDoc,
} from '@sora/shared';
import { StorageImage } from './StorageImage';
import { useApi } from '../useApi';

const MAX_MB = 10;

/** Uploads files under `${prefix}/` with random names; returns their storage paths. */
async function uploadAll(prefix: string, files: File[]): Promise<string[]> {
  const out: string[] = [];
  for (const f of files) {
    if (f.size > MAX_MB * 1024 * 1024) throw new Error(`Ukuran file maksimal ${MAX_MB} MB`);
    const ext = f.type === 'application/pdf' ? 'pdf' : (f.name.split('.').pop() ?? 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg';
    const path = `${prefix}/${crypto.randomUUID().replace(/-/g, '')}.${ext}`;
    await uploadBytes(ref(fb().storage, path), f, { contentType: f.type });
    out.push(path);
  }
  return out;
}

function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(e instanceof Error && !('status' in e) ? e.message : errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

function PhotoInput({ label, internal, onInternal, onFiles }: { label: string; internal: boolean; onInternal: (v: boolean) => void; onFiles: (f: File[]) => void }) {
  return (
    <Field label={label} hint="Maks. 6 foto, 10 MB per foto">
      <div className="space-y-2">
        <Input type="file" accept="image/*" multiple onChange={(e) => onFiles(Array.from(e.target.files ?? []).slice(0, 6))} />
        <label className="flex items-center gap-2 text-sm text-ink-700">
          <input type="checkbox" className="h-4 w-4 rounded" checked={internal} onChange={(e) => onInternal(e.target.checked)} />
          Foto internal (tidak ditampilkan ke pelanggan)
        </label>
      </div>
    </Field>
  );
}

const BUYING = ['payment_confirmed', 'purchasing', 'purchased'];

/** Per-item operational actions: buy, out of stock, receive, inspect, resolve an issue. */
export function ItemOps({ order, item }: { order: OrderDoc & { id: string }; item: OrderItemDoc & { id: string } }) {
  const { role } = useAuth();
  const [mode, setMode] = useState<'buy' | 'oos' | 'receive' | 'inspect' | 'resolve' | null>(null);
  const s = item.productStatus;
  const canBuy = hasPermission(role, 'purchases.write') && BUYING.includes(order.status) && (s === 'waiting_for_purchase' || s === 'purchasing');
  const canReceive = hasPermission(role, 'warehouse.write') && (s === 'purchased' || s === 'in_transit_to_warehouse');
  const canInspect =
    hasPermission(role, 'warehouse.write') && ['received', 'inspection', 'issue_found', 'ready_for_consolidation'].includes(s) && !item.issueResolution &&
    ['purchasing', 'purchased', 'arrived_jp_warehouse', 'inspection'].includes(order.status);
  const canResolve = hasPermission(role, 'issues.resolve') && s === 'issue_found';

  const info: ReactNode[] = [];
  if (item.purchasedAt) info.push(<span key="p">Dibeli {formatDateTime(item.purchasedAt)}</span>);
  if (item.receivedAt) info.push(<span key="r">Tiba gudang {formatDateTime(item.receivedAt)}</span>);
  if (item.cancelReason) info.push(<span key="c" className="text-red-700">{item.cancelReason}</span>);

  return (
    <div className="mt-4 space-y-3 border-t border-ink-100 pt-4">
      {info.length > 0 && <p className="flex flex-wrap gap-x-3 text-xs text-ink-600">{info}</p>}
      {item.inspection && (
        <p className={`text-sm ${item.inspection.result === 'issue' ? 'text-amber-800' : 'text-emerald-800'}`}>
          Inspeksi: {item.inspection.result === 'ok' ? 'lolos' : `ada masalah — ${item.inspection.note}`}
          {item.issueResolution && ` · Keputusan: ${ISSUE_DECISION_LABELS[item.issueResolution.decision]}${item.issueResolution.note ? ` (${item.issueResolution.note})` : ''}`}
        </p>
      )}
      {item.photoPaths && item.photoPaths.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {item.photoPaths.map((p) => (
            <StorageImage key={p} path={p} className="h-16 w-16 rounded-lg object-cover ring-1 ring-ink-100" />
          ))}
        </div>
      )}
      {!mode && (canBuy || canReceive || canInspect || canResolve) && (
        <div className="flex flex-wrap gap-2">
          {canBuy && <Button size="sm" onClick={() => setMode('buy')}>Catat pembelian</Button>}
          {canBuy && <Button size="sm" variant="ghost" onClick={() => setMode('oos')}>Stok habis</Button>}
          {canReceive && <Button size="sm" onClick={() => setMode('receive')}>Terima di gudang</Button>}
          {canInspect && <Button size="sm" variant="secondary" onClick={() => setMode('inspect')}>{s === 'received' ? 'Inspeksi' : 'Inspeksi ulang'}</Button>}
          {canResolve && <Button size="sm" onClick={() => setMode('resolve')}>Catat keputusan pelanggan</Button>}
        </div>
      )}
      {mode === 'buy' && <PurchaseForm order={order} item={item} onDone={() => setMode(null)} />}
      {mode === 'oos' && <OutOfStockForm orderId={order.id} itemId={item.id} onDone={() => setMode(null)} />}
      {mode === 'receive' && <ReceiveForm orderId={order.id} itemId={item.id} onDone={() => setMode(null)} />}
      {mode === 'inspect' && <InspectForm orderId={order.id} itemId={item.id} onDone={() => setMode(null)} />}
      {mode === 'resolve' && <ResolveForm orderId={order.id} itemId={item.id} onDone={() => setMode(null)} />}
    </div>
  );
}

function FormShell({ onSubmit, busy, error, onCancel, submit, children }: { onSubmit: () => void; busy: boolean; error: string | null; onCancel: () => void; submit: string; children: ReactNode }) {
  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit();
      }}
      className="grid gap-3 rounded-xl bg-ink-50 p-4 sm:grid-cols-2"
    >
      {children}
      {error && <Alert tone="error" className="sm:col-span-2">{error}</Alert>}
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" size="sm" loading={busy}>{submit}</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>Batal</Button>
      </div>
    </form>
  );
}

function PurchaseForm({ order, item, onDone }: { order: OrderDoc & { id: string }; item: OrderItemDoc & { id: string }; onDone: () => void }) {
  const a = useAction();
  const [f, setF] = useState({
    purchasedAt: new Date().toISOString().slice(0, 10),
    unitPriceJpy: String(item.priceJpy ?? ''),
    quantity: String(item.quantity),
    domesticShippingJpy: '0',
    taxJpy: '0',
    rate: '',
    store: item.marketplace ?? '',
    jpTrackingNo: '',
    note: '',
  });
  const [receipt, setReceipt] = useState<File | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const total = Number(f.unitPriceJpy) * Number(f.quantity) + Number(f.domesticShippingJpy) + Number(f.taxJpy);

  return (
    <FormShell
      busy={a.busy}
      error={a.error}
      onCancel={onDone}
      submit="Simpan pembelian"
      onSubmit={() =>
        a.run(async () => {
          const receiptPath = receipt ? (await uploadAll(`receipts/${order.id}`, [receipt]))[0] : '';
          await api(`/admin/orders/${order.id}/items/${item.id}/purchase`, {
            body: { ...f, purchasedAt: new Date(`${f.purchasedAt}T12:00`).toISOString(), receiptPath },
          });
          onDone();
        })
      }
    >
      <Field label="Tanggal beli"><Input type="date" value={f.purchasedAt} onChange={set('purchasedAt')} required /></Field>
      <Field label="Toko / marketplace"><Input value={f.store} onChange={set('store')} /></Field>
      <Field label="Harga satuan aktual (JPY)"><Input type="number" min={0} value={f.unitPriceJpy} onChange={set('unitPriceJpy')} required /></Field>
      <Field label="Jumlah"><Input type="number" min={1} value={f.quantity} onChange={set('quantity')} required /></Field>
      <Field label="Ongkir domestik Jepang (JPY)"><Input type="number" min={0} value={f.domesticShippingJpy} onChange={set('domesticShippingJpy')} /></Field>
      <Field label="Pajak (JPY)"><Input type="number" min={0} value={f.taxJpy} onChange={set('taxJpy')} /></Field>
      <Field label="Kurs aktual (Rp per ¥1)" hint="Kurs kartu/transfer yang benar-benar dipakai"><Input type="number" step="0.01" min={0} value={f.rate} onChange={set('rate')} required /></Field>
      <Field label="Resi Jepang"><Input value={f.jpTrackingNo} onChange={set('jpTrackingNo')} /></Field>
      <Field label="Struk / bukti beli" hint="Gambar atau PDF"><Input type="file" accept="image/*,application/pdf" onChange={(e) => setReceipt(e.target.files?.[0] ?? null)} /></Field>
      <Field label="Catatan"><Input value={f.note} onChange={set('note')} maxLength={500} /></Field>
      <p className="text-sm text-ink-700 sm:col-span-2">
        Total {formatJpy(total || 0)}
        {Number(f.rate) > 0 && ` ≈ ${formatIdr(Math.ceil(total * Number(f.rate)))}`} · dicatat ke buku besar sebagai biaya pembelian.
        {item.priceJpy != null && Number(f.unitPriceJpy) > item.priceJpy && <span className="text-amber-700"> Harga lebih tinggi dari penawaran ({formatJpy(item.priceJpy)}).</span>}
      </p>
    </FormShell>
  );
}

function OutOfStockForm({ orderId, itemId, onDone }: { orderId: string; itemId: string; onDone: () => void }) {
  const a = useAction();
  const [note, setNote] = useState('');
  return (
    <FormShell busy={a.busy} error={a.error} onCancel={onDone} submit="Tandai stok habis" onSubmit={() => a.run(async () => { await api(`/admin/orders/${orderId}/items/${itemId}/out-of-stock`, { body: { note } }); onDone(); })}>
      <Field label="Catatan" className="sm:col-span-2" hint="Produk dibatalkan dan harganya dicatat sebagai saldo pengembalian pelanggan.">
        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </Field>
    </FormShell>
  );
}

function ReceiveForm({ orderId, itemId, onDone }: { orderId: string; itemId: string; onDone: () => void }) {
  const a = useAction();
  const [files, setFiles] = useState<File[]>([]);
  const [internal, setInternal] = useState(false);
  const [note, setNote] = useState('');
  return (
    <FormShell
      busy={a.busy}
      error={a.error}
      onCancel={onDone}
      submit="Konfirmasi diterima"
      onSubmit={() =>
        a.run(async () => {
          const photoPaths = await uploadAll(`${internal ? 'warehouse-internal' : 'warehouse'}/${orderId}`, files);
          await api(`/admin/orders/${orderId}/items/${itemId}/receive`, { body: { photoPaths, note } });
          onDone();
        })
      }
    >
      <PhotoInput label="Foto barang diterima" internal={internal} onInternal={setInternal} onFiles={setFiles} />
      <Field label="Catatan"><Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field>
    </FormShell>
  );
}

function InspectForm({ orderId, itemId, onDone }: { orderId: string; itemId: string; onDone: () => void }) {
  const a = useAction();
  const [result, setResult] = useState<'ok' | 'issue'>('ok');
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [internal, setInternal] = useState(false);
  return (
    <FormShell
      busy={a.busy}
      error={a.error}
      onCancel={onDone}
      submit="Simpan hasil inspeksi"
      onSubmit={() =>
        a.run(async () => {
          const photoPaths = await uploadAll(`${internal ? 'warehouse-internal' : 'warehouse'}/${orderId}`, files);
          await api(`/admin/orders/${orderId}/items/${itemId}/inspect`, { body: { result, note, photoPaths } });
          onDone();
        })
      }
    >
      <Field label="Hasil">
        <Select value={result} onChange={(e) => setResult(e.target.value as 'ok' | 'issue')}>
          <option value="ok">Lolos</option>
          <option value="issue">Ada masalah</option>
        </Select>
      </Field>
      <Field label={result === 'issue' ? 'Jelaskan masalahnya (dilihat pelanggan)' : 'Catatan'}>
        <TextArea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} required={result === 'issue'} />
      </Field>
      <PhotoInput label="Foto inspeksi" internal={internal} onInternal={setInternal} onFiles={setFiles} />
    </FormShell>
  );
}

function ResolveForm({ orderId, itemId, onDone }: { orderId: string; itemId: string; onDone: () => void }) {
  const a = useAction();
  const [decision, setDecision] = useState<(typeof ISSUE_DECISIONS)[number]>('ship_as_is');
  const [note, setNote] = useState('');
  return (
    <FormShell busy={a.busy} error={a.error} onCancel={onDone} submit="Simpan keputusan" onSubmit={() => a.run(async () => { await api(`/admin/orders/${orderId}/items/${itemId}/resolve-issue`, { body: { decision, note } }); onDone(); })}>
      <Field label="Pilihan pelanggan" hint="Retur atau refund membatalkan produk ini dan mencatat saldo pengembalian.">
        <Select value={decision} onChange={(e) => setDecision(e.target.value as typeof decision)}>
          {ISSUE_DECISIONS.map((d) => <option key={d} value={d}>{ISSUE_DECISION_LABELS[d]}</option>)}
        </Select>
      </Field>
      <Field label="Catatan"><Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Mis. dikonfirmasi via WA 10/12" /></Field>
    </FormShell>
  );
}

const EXTRA_LABELS = {
  pending_approval: 'Menunggu persetujuan pelanggan',
  awaiting_payment: 'Disetujui, menunggu pembayaran',
  payment_verification: 'Bukti bayar menunggu verifikasi',
  paid: 'Lunas',
  rejected: 'Ditolak pelanggan',
  waived: 'Dihapuskan',
} as const;

/** Weighing, cargo difference, credit and local courier for one order. */
export function ShippingPanel({ order }: { order: OrderDoc & { id: string } }) {
  const { role } = useAuth();
  const canWeigh = hasPermission(role, 'warehouse.write') && ['arrived_jp_warehouse', 'inspection'].includes(order.status);
  const canCourier = hasPermission(role, 'orders.status') && ['arrived_id', 'ready_for_delivery'].includes(order.status);
  const c = order.cargoActual;
  const x = order.extraCharge;
  if (!canWeigh && !canCourier && !c && !order.courier && !(order.creditIdr ?? 0)) return null;

  return (
    <Card className="space-y-4">
      <h2 className="font-semibold">Timbang & pengiriman</h2>
      {c && (
        <div className="text-sm">
          <p>
            Ditimbang {formatDateTime(c.weighedAt)}: {c.weightKg} kg aktual
            {c.dimensions && `, ${c.dimensions.lengthCm}×${c.dimensions.widthCm}×${c.dimensions.heightCm} cm (volumetrik ${c.volumetricKg} kg)`} →{' '}
            <strong>{c.chargeableKg} kg tertagih</strong>, ongkir {formatIdr(c.amountIdr)} (estimasi {formatIdr(c.quotedIdr)}, selisih {c.differencePercent}%).
          </p>
          <p className="text-ink-600">
            {c.outcome === 'within_tolerance' && 'Dalam toleransi: tagihan tidak berubah.'}
            {c.outcome === 'credit' && `Lebih ringan: ${formatIdr(-c.differenceIdr)} dicatat sebagai saldo pengembalian.`}
            {c.outcome === 'extra_charge' && 'Lebih berat dari toleransi: ada tagihan tambahan.'}
          </p>
        </div>
      )}
      {x && <ExtraChargeRow order={order} />}
      {(order.creditIdr ?? 0) > 0 && (
        <p className="text-sm text-amber-800">Saldo pengembalian ke pelanggan: {formatIdr(order.creditIdr ?? 0)} (dibayarkan lewat modul refund, Fase 4).</p>
      )}
      {order.shipmentCode && <p className="text-sm text-ink-700">Batch: {order.shipmentCode}</p>}
      {order.courier && (
        <p className="text-sm">
          Kurir lokal: <strong>{order.courier.courier}</strong>
          {order.courier.trackingNo && ` · resi ${order.courier.trackingNo}`}
        </p>
      )}
      {canWeigh && <WeighForm orderId={order.id} again={!!c} hemat={order.shippingMode === 'hemat'} />}
      {canCourier && <CourierForm orderId={order.id} current={order.courier ?? null} />}
    </Card>
  );
}

function ExtraChargeRow({ order }: { order: OrderDoc & { id: string } }) {
  const { role } = useAuth();
  const x = order.extraCharge!;
  const a = useAction();
  const [reason, setReason] = useState('');
  const [open, setOpen] = useState(false);
  const canWaive = hasPermission(role, 'charges.waive') && ['pending_approval', 'awaiting_payment', 'rejected'].includes(x.status) && x.paidIdr === 0;
  return (
    <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-100">
      <p>
        Tagihan tambahan kargo <strong>{formatIdr(x.amountIdr)}</strong> · {EXTRA_LABELS[x.status]}
        {x.paidIdr > 0 && ` · terbayar ${formatIdr(x.paidIdr)}`}
      </p>
      <p className="text-xs">{x.reason}{x.note && ` · Catatan pelanggan: ${x.note}`}</p>
      {canWaive && !open && <Button size="sm" variant="ghost" className="mt-2" onClick={() => setOpen(true)}>Hapuskan tagihan</Button>}
      {open && (
        <form
          className="mt-2 flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            a.run(async () => {
              await api(`/admin/orders/${order.id}/extra-charge/waive`, { body: { reason } });
              setOpen(false);
            });
          }}
        >
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Alasan (internal, tercatat di audit log)" required minLength={5} />
          <Button type="submit" size="sm" variant="danger" loading={a.busy}>Hapuskan</Button>
        </form>
      )}
      {a.error && <Alert tone="error" className="mt-2">{a.error}</Alert>}
    </div>
  );
}

function WeighForm({ orderId, again, hemat }: { orderId: string; again: boolean; hemat: boolean }) {
  const a = useAction();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ weightKg: '', lengthCm: '', widthCm: '', heightCm: '', note: '' });
  const [files, setFiles] = useState<File[]>([]);
  const [internal, setInternal] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  if (!open) return <Button size="sm" variant={again ? 'secondary' : 'primary'} onClick={() => setOpen(true)}>{again ? 'Timbang ulang' : 'Timbang paket'}</Button>;
  const dims = f.lengthCm && f.widthCm && f.heightCm ? { lengthCm: Number(f.lengthCm), widthCm: Number(f.widthCm), heightCm: Number(f.heightCm) } : null;
  return (
    <FormShell
      busy={a.busy}
      error={a.error}
      onCancel={() => setOpen(false)}
      submit="Simpan hasil timbang"
      onSubmit={() =>
        a.run(async () => {
          const photoPaths = await uploadAll(`${internal ? 'warehouse-internal' : 'warehouse'}/${orderId}`, files);
          await api(`/admin/orders/${orderId}/weigh`, { body: { weightKg: Number(f.weightKg), dimensions: dims, photoPaths, note: f.note } });
          setOpen(false);
        })
      }
    >
      {hemat && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900 sm:col-span-2">
          Order <strong>Hemat</strong>: repack dulu, lalu timbang paket beserta bahan packing. Ukuran kardus tidak dipakai untuk tagihan.
        </p>
      )}
      <Field label="Berat paket (kg)"><Input type="number" step="0.01" min={0} value={f.weightKg} onChange={set('weightKg')} required /></Field>
      <div className="grid grid-cols-3 gap-2">
        <Field label="P (cm)"><Input type="number" min={0} value={f.lengthCm} onChange={set('lengthCm')} /></Field>
        <Field label="L (cm)"><Input type="number" min={0} value={f.widthCm} onChange={set('widthCm')} /></Field>
        <Field label="T (cm)"><Input type="number" min={0} value={f.heightCm} onChange={set('heightCm')} /></Field>
      </div>
      <PhotoInput label="Foto timbangan / paket" internal={internal} onInternal={setInternal} onFiles={setFiles} />
      <Field label="Catatan"><Input value={f.note} onChange={set('note')} maxLength={500} /></Field>
      <p className="text-xs text-ink-500 sm:col-span-2">Semua produk harus sudah lolos inspeksi. Tarif dan aturan berat mengikuti penawaran yang disetujui pelanggan.</p>
    </FormShell>
  );
}

function CourierForm({ orderId, current }: { orderId: string; current: OrderDoc['courier'] }) {
  const a = useAction();
  const [open, setOpen] = useState(!current);
  const [f, setF] = useState({ courier: current?.courier ?? '', trackingNo: current?.trackingNo ?? '', note: '' });
  if (!open) return <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>Ubah kurir/resi</Button>;
  return (
    <FormShell busy={a.busy} error={a.error} onCancel={() => setOpen(false)} submit="Simpan & kabari pelanggan" onSubmit={() => a.run(async () => { await api(`/admin/orders/${orderId}/courier`, { body: f }); setOpen(false); })}>
      <Field label="Kurir lokal"><Input value={f.courier} onChange={(e) => setF({ ...f, courier: e.target.value })} placeholder="JNE, J&T, SiCepat, ambil sendiri…" required /></Field>
      <Field label="Nomor resi"><Input value={f.trackingNo} onChange={(e) => setF({ ...f, trackingNo: e.target.value })} /></Field>
      <Field label="Catatan" className="sm:col-span-2"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={500} /></Field>
    </FormShell>
  );
}

interface Purchase {
  id: string;
  itemId: string;
  purchasedAt: string;
  store: string;
  totalJpy: number;
  rate: number;
  costIdr: number;
  quotedPriceJpy: number | null;
  unitPriceJpy: number;
  jpTrackingNo: string;
  receiptPath: string;
}

/** Internal purchase records (cost). Japan Ops, Finance, Super Admin. */
export function PurchasesPanel({ orderId, items }: { orderId: string; items: (OrderItemDoc & { id: string })[] }) {
  const res = useApi<{ purchases: Purchase[] }>(`/admin/orders/${orderId}/purchases`);
  const list = res.data?.purchases ?? [];
  const purchasedCount = items.filter((i) => i.purchaseId).length;
  // reload when a new purchase appears on an item
  const [seen, setSeen] = useState(purchasedCount);
  if (seen !== purchasedCount) {
    setSeen(purchasedCount);
    res.reload();
  }
  if (list.length === 0) return null;
  const total = list.reduce((a, p) => a + p.costIdr, 0);
  return (
    <Card>
      <h2 className="font-semibold">Pembelian (internal)</h2>
      <table className="mt-3 w-full text-sm">
        <tbody className="divide-y divide-ink-100">
          {list.map((p) => {
            const item = items.find((i) => i.id === p.itemId);
            return (
              <tr key={p.id}>
                <td className="py-1.5">
                  #{(item?.position ?? 0) + 1} {item?.name} · {p.store} · {formatDateTime(p.purchasedAt)}
                  {p.jpTrackingNo && ` · resi ${p.jpTrackingNo}`}
                  {p.quotedPriceJpy != null && p.unitPriceJpy !== p.quotedPriceJpy && (
                    <span className="text-amber-700"> · harga penawaran {formatJpy(p.quotedPriceJpy)}</span>
                  )}
                </td>
                <td className="py-1.5 text-right whitespace-nowrap">
                  {formatJpy(p.totalJpy)} × {p.rate} = {formatIdr(p.costIdr)}
                </td>
              </tr>
            );
          })}
          <tr className="font-semibold">
            <td className="py-1.5">Total biaya pembelian</td>
            <td className="py-1.5 text-right">{formatIdr(total)}</td>
          </tr>
        </tbody>
      </table>
    </Card>
  );
}
