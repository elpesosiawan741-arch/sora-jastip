import { Link } from 'react-router';
import { collection, orderBy, query, where } from 'firebase/firestore';
import { Alert, PageLoader, StatusBadge, buttonClass, fb, useAuth, useCollection } from '@sora/client';
import { formatDateTime, type OrderDoc } from '@sora/shared';
import { Bag } from '../components/Bag';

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
          <h1 className="text-4xl font-bold leading-tight text-ink-900 sm:text-5xl">Pesanan saya</h1>
          <p className="mt-2 text-ink-700">Semua request dan statusnya.</p>
        </div>
        {orders.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <Link to="/toko" className={buttonClass('secondary')}>
              Belanja di Toko
            </Link>
            <Link to="/akun/request-baru" className={buttonClass('primary')}>
              + Request baru
            </Link>
          </div>
        )}
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {loading ? (
        <PageLoader />
      ) : orders.length === 0 ? (
        <div className="rounded-xl bg-kinari px-6 py-14 text-center">
          <Bag className="mx-auto h-28" />
          <p className="mt-5 font-serif text-2xl font-bold text-ink-900">Belum ada pesanan</p>
          <p className="mx-auto mt-2 max-w-md text-ink-700">
            Pilih barang Jepang di Toko dengan harga sudah termasuk ongkir ke Indonesia, atau tempel link produk dari toko Jepang mana saja dan kami kirim
            penawarannya ke sini.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to="/toko" className={buttonClass('primary', 'lg')}>
              Belanja di Toko
            </Link>
            <Link to="/akun/request-baru" className={buttonClass('secondary', 'lg')}>
              Kirim link
            </Link>
          </div>
        </div>
      ) : (
        <ul className="space-y-3">
          {orders.map((o) => (
            <li key={o.id}>
              <Link
                to={`/akun/pesanan/${o.id}`}
                className="flex flex-col items-start gap-3 rounded-xl sm:flex-row sm:items-center sm:justify-between sm:gap-4 bg-white p-5 transition hover:-translate-y-0.5 hover:shadow-lg motion-reduce:transform-none"
              >
                <div className="min-w-0">
                  <p className="text-lg font-bold tabular-nums text-ink-900">{o.orderNo}</p>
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
