import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { collection, limit, orderBy, query } from 'firebase/firestore';
import { Alert, Input, PageLoader, Select, StatusBadge, fb, useCollection } from '@sora/client';
import { formatDateTime, ORDER_STATUSES, ORDER_STATUS_LABELS, type OrderDoc, type OrderStatus } from '@sora/shared';

const CLOSED: OrderStatus[] = ['completed', 'cancelled'];

export function OrdersPage() {
  const [params, setParams] = useSearchParams();
  const statusParam = params.get('status') ?? 'active';
  const [search, setSearch] = useState('');
  const [source, setSource] = useState<'all' | 'store' | 'request'>('all');
  const { data: orders, loading, error } = useCollection<OrderDoc>(
    query(collection(fb().db, 'orders'), orderBy('createdAt', 'desc'), limit(500)),
    [],
  );

  const filtered = useMemo(() => {
    const wanted = statusParam === 'all' || statusParam === 'active' ? null : (statusParam.split(',') as OrderStatus[]);
    const s = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusParam === 'active' && CLOSED.includes(o.status)) return false;
      if (wanted && !wanted.includes(o.status)) return false;
      if (source !== 'all' && (o.source ?? 'request') !== source) return false;
      if (s && !`${o.orderNo} ${o.customerName} ${o.customerEmail} ${o.customerWhatsapp}`.toLowerCase().includes(s)) return false;
      return true;
    });
  }, [orders, statusParam, search, source]);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold tracking-tight">Order</h1>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Select
          aria-label="Filter status"
          className="sm:max-w-xs"
          value={statusParam}
          onChange={(e) => setParams(e.target.value === 'active' ? {} : { status: e.target.value })}
        >
          <option value="active">Semua yang aktif</option>
          <option value="all">Semua status</option>
          {!['active', 'all', ...ORDER_STATUSES].includes(statusParam) && <option value={statusParam}>Filter dari beranda</option>}
          {ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {ORDER_STATUS_LABELS[s]}
            </option>
          ))}
        </Select>
        <Select aria-label="Filter sumber" className="sm:max-w-44" value={source} onChange={(e) => setSource(e.target.value as typeof source)}>
          <option value="all">Semua sumber</option>
          <option value="store">Dari Toko</option>
          <option value="request">Request custom</option>
        </Select>
        <Input placeholder="Cari nomor order, nama, email, atau WhatsApp" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {loading ? (
        <PageLoader />
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-ink-100">
          <table className="min-w-full text-sm">
            <thead className="bg-ink-50 text-left text-xs uppercase tracking-wide text-ink-500">
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Pelanggan</th>
                <th className="px-4 py-3">Produk</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Dibuat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {filtered.map((o) => (
                <tr key={o.id} className="hover:bg-ink-50">
                  <td className="px-4 py-3 font-medium">
                    <Link to={`/orders/${o.id}`} className="text-brand-700 hover:underline">
                      {o.orderNo}
                    </Link>
                    {o.source === 'store' && <span className="ml-2 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700">Toko</span>}
                    {o.shippingMode === 'hemat' && <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">Hemat</span>}
                  </td>
                  <td className="px-4 py-3">{o.customerName}</td>
                  <td className="px-4 py-3">{o.itemCount}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={o.status} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-ink-600">{formatDateTime(o.createdAt)}</td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-ink-500">
                    Tidak ada order.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
