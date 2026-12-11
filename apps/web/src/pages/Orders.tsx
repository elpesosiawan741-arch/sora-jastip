import { Link } from 'react-router';
import { collection, orderBy, query, where } from 'firebase/firestore';
import { Alert, EmptyState, PageLoader, StatusBadge, buttonClass, fb, useAuth, useCollection } from '@sora/client';
import { formatDateTime, type OrderDoc } from '@sora/shared';

export function OrdersPage() {
  const { user } = useAuth();
  const { data: orders, loading, error } = useCollection<OrderDoc>(
    user ? query(collection(fb().db, 'orders'), where('customerId', '==', user.uid), orderBy('createdAt', 'desc')) : null,
    [user?.uid],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Pesanan saya</h1>
          <p className="mt-1 text-sm text-ink-600">Semua request dan statusnya.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/toko" className={buttonClass('secondary')}>
            Belanja di Toko
          </Link>
          <Link to="/akun/request-baru" className={buttonClass('primary')}>
            + Request baru
          </Link>
        </div>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {loading ? (
        <PageLoader />
      ) : orders.length === 0 ? (
        <EmptyState
          title="Belum ada pesanan"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link to="/toko" className={buttonClass('primary')}>
                Belanja di Toko
              </Link>
              <Link to="/akun/request-baru" className={buttonClass('secondary')}>
                Request barang lain
              </Link>
            </div>
          }
        >
          Pilih barang Jepang di Toko dengan harga sudah termasuk ongkir ke Indonesia, atau tempel link produk dari toko Jepang mana saja dan kami
          kirim penawarannya ke sini.
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {orders.map((o) => (
            <li key={o.id}>
              <Link
                to={`/akun/pesanan/${o.id}`}
                className="flex items-center justify-between gap-4 rounded-2xl bg-white p-4 ring-1 ring-ink-100 transition hover:ring-brand-200 sm:p-5"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-ink-900">{o.orderNo}</p>
                  <p className="mt-0.5 text-sm text-ink-600">
                    {o.itemCount} produk · {formatDateTime(o.createdAt)}
                  </p>
                </div>
                <StatusBadge status={o.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
