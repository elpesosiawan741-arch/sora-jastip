import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Alert, Button, Field, Spinner, TextArea, api, buttonClass, cx, errorMessage, publicStorageUrl, useAuth } from '@sora/client';
import { formatIdr, type ShippingMode, type StoreQuoteView } from '@sora/shared';
import { track } from '../analytics';
import { SiteHeader } from '../components/SiteHeader';
import { SiteFooter } from '../components/SiteFooter';
import { cart, MAX_QTY, useCart } from '../store/cart';

const kg = (n: number) => `${n.toLocaleString('id-ID', { maximumFractionDigits: 2 })} kg`;

export function CartPage() {
  const items = useCart();
  const { user, profile, role } = useAuth();
  const navigate = useNavigate();
  const [quote, setQuote] = useState<StoreQuoteView | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Hemat is asked for first; the API falls back to Langsung when the cart cannot ship Hemat.
  const [mode, setMode] = useState<ShippingMode>('hemat');
  const cartBody = () => ({ items: items.map(({ productId, variantId, quantity }) => ({ productId, variantId, quantity })), shippingMode: mode });

  const key = JSON.stringify(items.map((i) => [i.productId, i.variantId, i.quantity]));
  useEffect(() => {
    document.title = 'Keranjang · Sora Jastip';
    if (items.length === 0) {
      setQuote(null);
      return;
    }
    let alive = true;
    setQuoteError(null);
    api<StoreQuoteView>('/store/quote', { auth: false, body: cartBody() })
      .then((q) => alive && setQuote(q))
      .catch((e) => alive && setQuoteError(errorMessage(e)));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, mode]);

  const problem = (productId: string, variantId: string) => quote?.problems.find((p) => p.productId === productId && p.variantId === variantId)?.message;
  const linePrice = (productId: string, variantId: string) => quote?.lines.find((l) => l.productId === productId && l.variantId === variantId);
  const hasProblems = (quote?.problems.length ?? 0) > 0;

  async function checkout() {
    setError(null);
    if (!user) {
      navigate(`/masuk?next=${encodeURIComponent('/keranjang')}`);
      return;
    }
    if (!profile) {
      navigate(`/lengkapi-profil?next=${encodeURIComponent('/keranjang')}`);
      return;
    }
    if (!quote) return;
    setBusy(true);
    try {
      const r = await api<{ id: string }>('/store/checkout', {
        body: {
          items: items.map(({ productId, variantId, quantity }) => ({ productId, variantId, quantity })),
          shippingMode: quote.shippingMode ?? 'langsung',
          customerNotes: notes,
          expectedTotalIdr: quote.totalIdr,
        },
      });
      track.orderPlaced(quote.totalIdr);
      cart.clear();
      navigate(`/akun/pesanan/${r.id}?baru=toko`);
    } catch (e) {
      setError(errorMessage(e));
      // prices or stock changed: refresh the summary
      api<StoreQuoteView>('/store/quote', { auth: false, body: cartBody() })
        .then(setQuote)
        .catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-washi">
      <SiteHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <h1 className="text-2xl font-bold tracking-tight text-ink-900 sm:text-3xl">Keranjang</h1>
        {items.length === 0 ? (
          <div className="mt-8 rounded-2xl bg-ink-50 px-6 py-14 text-center">
            <p className="font-semibold text-ink-900">Keranjang masih kosong</p>
            <Link to="/toko" className={`${buttonClass('primary')} mt-5`}>
              Lihat Toko
            </Link>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 lg:grid-cols-3">
            <ul className="space-y-3 lg:col-span-2">
              {items.map((it) => {
                const prob = problem(it.productId, it.variantId);
                const lp = linePrice(it.productId, it.variantId);
                return (
                  <li key={`${it.productId}:${it.variantId}`} className="flex gap-4 rounded-2xl p-4 ring-1 ring-ink-100">
                    <Link to={`/toko/${it.slug}`} className="h-20 w-20 flex-none overflow-hidden rounded-xl bg-ink-50">
                      {it.imagePath && <img src={publicStorageUrl(it.imagePath)} alt="" className="h-full w-full object-cover" loading="lazy" />}
                    </Link>
                    <div className="min-w-0 flex-1">
                      <Link to={`/toko/${it.slug}`} className="line-clamp-2 font-medium text-ink-900 hover:text-brand-700">
                        {it.name}
                      </Link>
                      {it.variantLabel && <p className="text-sm text-ink-500">{it.variantLabel}</p>}
                      <p className="mt-1 text-sm font-semibold text-ink-900">{formatIdr(lp?.unitPriceIdr ?? it.priceIdr)}</p>
                      {prob && <p className="mt-1 text-sm font-medium text-red-700">{prob}</p>}
                      <div className="mt-2 flex items-center gap-3">
                        <div className="inline-flex items-center rounded-lg ring-1 ring-ink-200">
                          <button type="button" className="px-2.5 py-1 disabled:opacity-40" onClick={() => cart.setQuantity(it.productId, it.variantId, it.quantity - 1)} disabled={it.quantity <= 1} aria-label="Kurangi">
                            −
                          </button>
                          <span className="w-8 text-center text-sm font-semibold">{it.quantity}</span>
                          <button type="button" className="px-2.5 py-1 disabled:opacity-40" onClick={() => cart.setQuantity(it.productId, it.variantId, it.quantity + 1)} disabled={it.quantity >= MAX_QTY} aria-label="Tambah">
                            +
                          </button>
                        </div>
                        <button type="button" className="text-sm text-ink-500 hover:text-red-700" onClick={() => cart.remove(it.productId, it.variantId)}>
                          Hapus
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="space-y-4">
              <div className="rounded-2xl bg-ink-50 p-5 ring-1 ring-ink-100">
                <h2 className="font-semibold text-ink-900">Ringkasan</h2>
                {quoteError && <Alert tone="error" className="mt-3">{quoteError}</Alert>}
                {!quote && !quoteError && (
                  <div className="flex justify-center py-6">
                    <Spinner className="h-6 w-6 text-brand-700" />
                  </div>
                )}
                {quote?.options?.hemat && (
                  <fieldset className="mt-3">
                    <legend className="text-sm font-medium text-ink-800">Cara kirim</legend>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {(['hemat', 'langsung'] as const).map((m) => {
                        const o = quote.options![m]!;
                        const on = (quote.shippingMode ?? 'langsung') === m;
                        return (
                          <button
                            key={m}
                            type="button"
                            aria-pressed={on}
                            onClick={() => setMode(m)}
                            className={cx('rounded-xl px-3 py-2 text-left ring-1', on ? 'bg-white ring-2 ring-brand-600' : 'bg-white/60 ring-ink-200 hover:ring-ink-300')}
                          >
                            <span className="block text-sm font-semibold text-ink-900">{m === 'hemat' ? 'Hemat' : 'Langsung'}</span>
                            <span className="block text-xs text-ink-600">{o.etaText}</span>
                            <span className="mt-1 block text-sm font-bold text-ink-900">{formatIdr(o.totalIdr)}</span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-ink-600">
                      {quote.shippingMode === 'hemat'
                        ? 'Hemat: barang dikeluarkan dari kardus toko dan dikemas ulang dengan rapat, ongkir dari berat asli termasuk bahan packing.'
                        : 'Langsung: dikirim apa adanya dengan kardus toko, lebih cepat, ongkir memakai berat volume bila kardusnya besar.'}
                    </p>
                  </fieldset>
                )}
                {quote && !quote.options?.hemat && (quote.hematBlockedBy?.length ?? 0) > 0 && (
                  <p className="mt-3 rounded-lg bg-white px-3 py-2 text-xs leading-relaxed text-ink-600 ring-1 ring-ink-100">
                    Pengiriman Hemat tidak tersedia karena {quote.hematBlockedBy!.join(', ')} harus dikirim dengan kardus aslinya. Pesan terpisah untuk mendapatkan harga Hemat
                    bagi barang lainnya.
                  </p>
                )}
                {quote && (
                  <dl className="mt-3 space-y-2 text-sm">
                    <div className="flex justify-between gap-3">
                      <dt className="text-ink-600">Harga barang (termasuk ongkir sesuai berat)</dt>
                      <dd className="font-medium">{formatIdr(quote.listedTotalIdr)}</dd>
                    </div>
                    {quote.cargoAdjustmentIdr !== 0 && (
                      <div className="flex justify-between gap-3">
                        <dt className="text-ink-600">
                          Penyesuaian berat kargo
                          <span className="block text-xs text-ink-500">
                            Berat {kg(quote.totalWeightKg)}, ditagih {kg(quote.chargeableKg)}
                            {quote.weightRule ? ` (${quote.weightRule})` : ''}
                          </span>
                        </dt>
                        <dd className="font-medium">{formatIdr(quote.cargoAdjustmentIdr)}</dd>
                      </div>
                    )}
                    {!!quote.repackFeeIdr && (
                      <div className="flex justify-between gap-3">
                        <dt className="text-ink-600">Biaya repack</dt>
                        <dd className="font-medium">{formatIdr(quote.repackFeeIdr)}</dd>
                      </div>
                    )}
                    <div className="flex justify-between gap-3 border-t border-ink-200 pt-2 text-base">
                      <dt className="font-semibold text-ink-900">Total</dt>
                      <dd className="font-bold text-brand-800">{formatIdr(quote.totalIdr)}</dd>
                    </div>
                  </dl>
                )}
                {quote && quote.cargoAdjustmentIdr > 0 && (
                  <p className="mt-3 text-xs leading-relaxed text-ink-600">
                    Ongkir kargo dihitung dari total berat pesanan{quote.weightRule ? `, ${quote.weightRule}` : ''}. Masih ada ruang {kg(Math.max(0, quote.chargeableKg - quote.totalWeightKg))} tanpa tambahan ongkir.{' '}
                    <Link to="/toko" className="text-brand-700 underline">
                      Tambah barang
                    </Link>
                  </p>
                )}
              </div>
              <Field label="Catatan untuk admin (opsional)">
                <TextArea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />
              </Field>
              {hasProblems && <Alert tone="warning">Ada barang yang tidak bisa dipesan. Hapus atau ubah jumlahnya dulu.</Alert>}
              {role && role !== 'customer' && <Alert tone="info">Anda login sebagai staf. Checkout hanya untuk akun pelanggan.</Alert>}
              {error && <Alert tone="error">{error}</Alert>}
              <Button size="lg" className="w-full" onClick={checkout} loading={busy} disabled={!quote || hasProblems || quote.totalIdr <= 0}>
                {user ? 'Checkout dan bayar' : 'Masuk untuk checkout'}
              </Button>
              <p className="text-xs leading-relaxed text-ink-500">
                Setelah checkout, pesanan menunggu pembayaran. Transfer sesuai total lalu unggah bukti bayar di halaman pesanan. Barang dibeli di Jepang setelah pembayaran
                terverifikasi.
              </p>
            </div>
          </div>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
