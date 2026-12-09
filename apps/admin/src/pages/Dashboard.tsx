import { Link } from 'react-router';
import { collection, limit, orderBy, query } from 'firebase/firestore';
import { Alert, Card, PageLoader, fb, useAuth, useCollection } from '@sora/client';
import { formatDateTime, hasPermission, ORDER_STATUS_LABELS, ROLE_LABELS, type OrderDoc, type OrderStatus } from '@sora/shared';

/** Work queues: which statuses each queue watches. */
const QUEUES: { title: string; statuses: OrderStatus[] }[] = [
  { title: 'Request baru', statuses: ['new_request'] },
  { title: 'Sedang ditinjau', statuses: ['under_review'] },
  { title: 'Menunggu pembayaran', statuses: ['quotation_sent', 'awaiting_payment', 'payment_verification'] },
  { title: 'Pembelian di Jepang', statuses: ['payment_confirmed', 'purchasing', 'purchased'] },
  { title: 'Di gudang Jepang', statuses: ['arrived_jp_warehouse', 'inspection', 'ready_for_shipping'] },
  { title: 'Pengiriman ke pelanggan', statuses: ['in_transit_id', 'arrived_id', 'ready_for_delivery'] },
];

export function DashboardPage() {
  const { role } = useAuth();
  const canSeeOrders = hasPermission(role, 'orders.read');
  const { data: orders, loading, error } = useCollection<OrderDoc>(
    canSeeOrders ? query(collection(fb().db, 'orders'), orderBy('createdAt', 'desc'), limit(500)) : null,
    [canSeeOrders],
  );

  if (!canSeeOrders) {
    return <Card>Selamat datang. Peran Anda: {role ? ROLE_LABELS[role] : '-'}.</Card>;
  }
  if (loading) return <PageLoader />;

  const count = (statuses: OrderStatus[]) => orders.filter((o) => statuses.includes(o.status)).length;
  const fresh = orders.filter((o) => o.status === 'new_request').slice(0, 10);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">Beranda</h1>
      {error && <Alert tone="error">{error}</Alert>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {QUEUES.map((q) => (
          <Link
            key={q.title}
            to={`/orders?status=${q.statuses.join(',')}`}
            className="rounded-2xl bg-white p-5 ring-1 ring-ink-100 transition hover:ring-brand-200"
          >
            <p className="text-sm text-ink-600">{q.title}</p>
            <p className="mt-1 text-3xl font-bold text-ink-900">{count(q.statuses)}</p>
            <p className="mt-1 text-xs text-ink-500">{q.statuses.map((s) => ORDER_STATUS_LABELS[s]).join(', ')}</p>
          </Link>
        ))}
      </div>
      <Card>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold">Request baru terbaru</h2>
          <Link to="/orders?status=new_request" className="text-sm font-medium text-brand-700">
            Lihat semua
          </Link>
        </div>
        {fresh.length === 0 ? (
          <p className="text-sm text-ink-500">Tidak ada request baru.</p>
        ) : (
          <ul className="divide-y divide-ink-100">
            {fresh.map((o) => (
              <li key={o.id}>
                <Link to={`/orders/${o.id}`} className="flex items-center justify-between gap-3 py-3 hover:text-brand-700">
                  <span>
                    <span className="font-medium">{o.orderNo}</span>
                    <span className="text-sm text-ink-600"> · {o.customerName} · {o.itemCount} produk</span>
                  </span>
                  <span className="text-xs text-ink-500">{formatDateTime(o.createdAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="text-xs text-ink-500">Angka dihitung dari 500 order terbaru.</p>
    </div>
  );
}
