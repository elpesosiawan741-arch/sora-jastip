import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { collection, query, where } from 'firebase/firestore';
import { Alert, Button, Card, Field, Input, PageLoader, Select, api, errorMessage, fb, useAuth, useCollection } from '@sora/client';
import { SHIPMENT_STATUS_LABELS, formatDateTime, formatIdr, hasPermission, type OrderDoc, type ShipmentStatus } from '@sora/shared';
import { useApi } from '../useApi';

interface Shipment {
  id: string;
  code: string;
  status: ShipmentStatus;
  orders: { orderId: string; orderNo: string; customerName: string; chargeableKg: number; shippingMode?: 'hemat' | 'langsung' }[];
  totalChargeableKg: number;
  partnerRef: string;
  note: string;
  createdAt: string;
  departedAt: string | null;
  arrivedAt: string | null;
  customsClearedAt: string | null;
}

const NEXT: Partial<Record<ShipmentStatus, { to: 'departed' | 'arrived_id' | 'customs_cleared'; label: string }>> = {
  preparing: { to: 'departed', label: 'Tandai berangkat' },
  departed: { to: 'arrived_id', label: 'Tandai tiba di Indonesia' },
  arrived_id: { to: 'customs_cleared', label: 'Tandai selesai bea cukai' },
};

export function ShipmentsPage() {
  const { role } = useAuth();
  const res = useApi<{ shipments: Shipment[] }>('/admin/shipments');
  const [partnerRef, setPartnerRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canWrite = hasPermission(role, 'shipments.write');

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/admin/shipments', { body: { partnerRef } });
      setPartnerRef('');
      await res.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold tracking-tight">Batch kirim</h1>
      <p className="text-sm text-ink-600">Order yang sudah ditimbang dan berstatus Siap Dikirim dikumpulkan per batch. Status batch menggerakkan status semua order di dalamnya.</p>
      {canWrite && (
        <Card>
          <form onSubmit={create} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field label="Referensi mitra kargo (opsional)" className="flex-1">
              <Input value={partnerRef} onChange={(e) => setPartnerRef(e.target.value)} maxLength={100} placeholder="No. AWB / manifest" />
            </Field>
            <Button type="submit" loading={busy}>Buat batch baru</Button>
          </form>
          {error && <Alert tone="error" className="mt-3">{error}</Alert>}
        </Card>
      )}
      {res.loading && !res.data && <PageLoader />}
      {res.error && <Alert tone="error">{res.error}</Alert>}
      {res.data?.shipments.length === 0 && <p className="text-sm text-ink-500">Belum ada batch.</p>}
      {res.data?.shipments.map((s) => <ShipmentCard key={s.id} s={s} onChange={res.reload} />)}
    </div>
  );
}

function ShipmentCard({ s, onChange }: { s: Shipment; onChange: () => Promise<void> }) {
  const { role } = useAuth();
  const canWrite = hasPermission(role, 'shipments.write');
  const canCost = hasPermission(role, 'shipments.costs');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pick, setPick] = useState('');
  const [showCosts, setShowCosts] = useState(false);
  const ready = useCollection<OrderDoc>(
    canWrite && s.status === 'preparing' ? query(collection(fb().db, 'orders'), where('status', '==', 'ready_for_shipping')) : null,
    [s.status, canWrite],
  );
  const candidates = ready.data.filter((o) => !o.shipmentId);
  const next = NEXT[s.status];

  async function act(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      await onChange();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">{s.code}</h2>
          <p className="text-sm text-ink-600">
            {s.orders.length} order · {s.totalChargeableKg} kg tertagih{s.partnerRef && ` · ${s.partnerRef}`} · dibuat {formatDateTime(s.createdAt)}
          </p>
          <p className="text-xs text-ink-500">
            {s.departedAt && `Berangkat ${formatDateTime(s.departedAt)} `}
            {s.arrivedAt && `· Tiba ${formatDateTime(s.arrivedAt)} `}
            {s.customsClearedAt && `· Bea cukai selesai ${formatDateTime(s.customsClearedAt)}`}
          </p>
        </div>
        <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-800">{SHIPMENT_STATUS_LABELS[s.status]}</span>
      </div>
      <ul className="divide-y divide-ink-100 text-sm">
        {s.orders.map((o) => (
          <li key={o.orderId} className="flex items-center justify-between gap-2 py-1.5">
            <span>
              <Link to={`/orders/${o.orderId}`} className="font-medium text-brand-700">{o.orderNo}</Link> · {o.customerName} · {o.chargeableKg} kg
              {o.shippingMode === 'hemat' && <span className="ml-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">Hemat</span>}
            </span>
            {canWrite && s.status === 'preparing' && (
              <Button size="sm" variant="ghost" loading={busy === o.orderId} onClick={() => act(o.orderId, () => api(`/admin/shipments/${s.id}/orders/${o.orderId}`, { method: 'DELETE' }))}>
                Keluarkan
              </Button>
            )}
          </li>
        ))}
      </ul>
      {canWrite && s.status === 'preparing' && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select aria-label="Tambah order" value={pick} onChange={(e) => setPick(e.target.value)} className="sm:max-w-sm">
            <option value="">{candidates.length ? 'Pilih order Siap Dikirim…' : 'Tidak ada order Siap Dikirim'}</option>
            {candidates.map((o) => (
              <option key={o.id} value={o.id}>
                {o.orderNo} · {o.customerName} · {o.cargoActual?.chargeableKg ?? '?'} kg{o.shippingMode === 'hemat' ? ' · Hemat' : ''}
              </option>
            ))}
          </Select>
          <Button size="sm" variant="secondary" disabled={!pick} loading={busy === 'add'} onClick={() => act('add', async () => { await api(`/admin/shipments/${s.id}/orders`, { body: { orderId: pick } }); setPick(''); })}>
            Tambah ke batch
          </Button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {canWrite && next && (
          <Button
            size="sm"
            loading={busy === 'status'}
            disabled={s.orders.length === 0}
            onClick={() => {
              if (!window.confirm(`${next.label} untuk ${s.orders.length} order? Pelanggan akan melihat update ini.`)) return;
              act('status', () => api(`/admin/shipments/${s.id}/status`, { body: { to: next.to } }));
            }}
          >
            {next.label}
          </Button>
        )}
        {canCost && (
          <Button size="sm" variant="ghost" onClick={() => setShowCosts((v) => !v)}>
            {showCosts ? 'Tutup biaya' : 'Biaya aktual (internal)'}
          </Button>
        )}
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {showCosts && <ShipmentCosts shipmentId={s.id} />}
    </Card>
  );
}

interface Cost {
  id: string;
  kind: 'cargo' | 'customs' | 'other';
  amountIdr: number;
  invoiceRef: string;
  note: string;
  createdAt: string;
  allocations: { orderNo: string; amountIdr: number; chargeableKg: number }[];
}

const KIND = { cargo: 'Kargo', customs: 'Bea cukai', other: 'Lainnya' };

function ShipmentCosts({ shipmentId }: { shipmentId: string }) {
  const res = useApi<{ costs: Cost[] }>(`/admin/shipments/${shipmentId}/costs`);
  const [f, setF] = useState({ amountIdr: '', kind: 'cargo', invoiceRef: '', note: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!window.confirm('Biaya dicatat ke buku besar dan tidak bisa dihapus. Lanjutkan?')) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/shipments/${shipmentId}/costs`, { body: { ...f, amountIdr: Number(f.amountIdr) } });
      setF({ amountIdr: '', kind: 'cargo', invoiceRef: '', note: '' });
      await res.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-xl bg-amber-50 p-4 text-sm ring-1 ring-amber-100">
      <p className="font-semibold text-amber-950">Biaya aktual — internal</p>
      {res.data?.costs.map((c) => (
        <div key={c.id}>
          <p>
            {KIND[c.kind]} {formatIdr(c.amountIdr)}{c.invoiceRef && ` · ${c.invoiceRef}`} · {formatDateTime(c.createdAt)}
          </p>
          <p className="text-xs text-ink-600">{c.allocations.map((a) => `${a.orderNo}: ${formatIdr(a.amountIdr)}`).join(' · ')}</p>
        </div>
      ))}
      <form onSubmit={add} className="grid gap-2 sm:grid-cols-4 sm:items-end">
        <Field label="Jenis">
          <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
            <option value="cargo">Kargo</option>
            <option value="customs">Bea cukai</option>
            <option value="other">Lainnya</option>
          </Select>
        </Field>
        <Field label="Jumlah (Rp)"><Input type="number" min={1} value={f.amountIdr} onChange={(e) => setF({ ...f, amountIdr: e.target.value })} required /></Field>
        <Field label="No. invoice"><Input value={f.invoiceRef} onChange={(e) => setF({ ...f, invoiceRef: e.target.value })} /></Field>
        <Button type="submit" size="sm" loading={busy}>Catat biaya</Button>
      </form>
      <p className="text-xs text-ink-600">Dibagi ke tiap order sesuai berat tertagih.</p>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}
