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
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <h1 className="text-4xl font-bold leading-tight text-ink-900 sm:text-5xl">Keranjang</h1>
        {items.length === 0 ? (
          <div className="mt-8 rounded-xl bg-kinari px-6 py-14 text-center">
            <svg viewBox="-50 -118 100 124" className="mx-auto h-28" aria-hidden="true">
              <path d="M-34-84h68l6 84h-80z" fill="#fffaf0" stroke="#171b26" strokeWidth="3" />
              <path d="M20-84h14l6 84H22z" fill="#d9cdb8" />
              <path d="M-16-84c0-28 32-28 32 0" fill="none" stroke="#171b26" strokeWidth="4" />
              <circle cx="-6" cy="-42" r="17" fill="#c8402e" />
            </svg>
            <p className="mt-5 font-serif text-2xl font-bold text-ink-900">Keranjang masih kosong</p>
            <p className="mt-2 text-ink-700">Pilih barang di Toko, atau kirim link barang yang Anda cari.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link to="/toko" className={buttonClass('primary', 'lg')}>
                Lihat Toko
              </Link>
              <Link to="/akun/request-baru" className={buttonClass('secondary', 'lg')}>
                Kirim link
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 items-start gap-6 lg:grid-cols-3 lg:gap-10">
            <ul className="space-y-3 lg:col-span-2">
              {items.map((it) => {
                const prob = problem(it.productId, it.variantId);
                const lp = linePrice(it.productId, it.variantId);
                return (
                  <li key={`${it.productId}:${it.variantId}`} className="flex gap-4 rounded-xl bg-white p-4 sm:gap-5 sm:p-5">
                    <Link to={`/toko/${it.slug}`} className="h-24 w-24 flex-none overflow-hidden rounded-lg bg-washi">
                      {it.imagePath && <img src={publicStorageUrl(it.imagePath)} alt="" className="h-full w-full object-cover" loading="lazy" />}
                    </Link>
                    <div className="min-w-0 flex-1">
                      <Link to={`/toko/${it.slug}`} className="line-clamp-2 font-medium text-ink-900 hover:underline">
                        {it.name}
                      </Link>
                      {it.variantLabel && <p className="text-sm text-ink-500">{it.variantLabel}</p>}
                      <p className="mt-1 text-lg font-bold tabular-nums text-ink-900">{formatIdr(lp?.unitPriceIdr ?? it.priceIdr)}</p>
                      {prob && <p className="mt-1 text-sm font-medium text-red-700">{prob}</p>}
                      <div className="mt-2 flex items-center gap-3">
                        <div className="inline-flex items-center rounded-full ring-1 ring-ink-300">
                          <button type="button" className="h-11 w-11 disabled:opacity-40" onClick={() => cart.setQuantity(it.productId, it.variantId, it.quantity - 1)} disabled={it.quantity <= 1} aria-label="Kurangi">
                            −
                          </button>
                          <span className="w-8 text-center text-sm font-semibold">{it.quantity}</span>
                          <button type="button" className="h-11 w-11 disabled:opacity-40" onClick={() => cart.setQuantity(it.productId, it.variantId, it.quantity + 1)} disabled={it.quantity >= MAX_QTY} aria-label="Tambah">
                            +
                          </button>
                        </div>
                        <button type="button" className="min-h-11 px-2 text-sm text-ink-600 underline underline-offset-4 hover:text-red-700" onClick={() => cart.remove(it.productId, it.variantId)}>
                          Hapus
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="space-y-4 lg:sticky lg:top-24">
              <div className="rounded-xl bg-kinari p-5 sm:p-6">
                <h2 className="text-2xl font-bold text-ink-900">Ringkasan</h2>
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
                            className={cx('rounded-xl px-3 py-2.5 text-left transition', on ? 'bg-ink-900 text-white' : 'bg-white text-ink-900 hover:bg-washi')}
                          >
                            <span className="block font-semibold">{m === 'hemat' ? 'Hemat' : 'Langsung'}</span>
                            <span className="block text-[13px]">{o.etaText}</span>
                            <span className="mt-1 block text-sm font-bold tabular-nums">{formatIdr(o.totalIdr)}</span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-2 text-[13px] leading-relaxed text-ink-700">
                      {quote.shippingMode === 'hemat'
                        ? 'Hemat: barang dikeluarkan dari kardus toko dan dikemas ulang dengan rapat, ongkir dari berat asli termasuk bahan packing.'
                        : 'Langsung: dikirim apa adanya dengan kardus toko, lebih cepat, ongkir memakai berat volume bila kardusnya besar.'}
                    </p>
                  </fieldset>
                )}
                {quote && !quote.options?.hemat && (quote.hematBlockedBy?.length ?? 0) > 0 && (
                  <p className="mt-3 rounded-lg bg-white px-3 py-2 text-[13px] leading-relaxed text-ink-700">
                    Pengiriman Hemat tidak tersedia karena {quote.hematBlockedBy!.join(', ')} harus dikirim dengan kardus aslinya. Pesan terpisah untuk mendapatkan harga Hemat
                    bagi barang lainnya.
                  </p>
                )}
                {quote && (
                  <dl className="mt-3 space-y-2 text-sm">
                    <div className="flex justify-between gap-3">
                      <dt className="text-ink-700">Harga barang (termasuk ongkir sesuai berat)</dt>
                      <dd className="font-medium">{formatIdr(quote.listedTotalIdr)}</dd>
                    </div>
                    {quote.cargoAdjustmentIdr !== 0 && (
                      <div className="flex justify-between gap-3">
                        <dt className="text-ink-700">
                          Penyesuaian berat kargo
                          <span className="block text-[13px]">
                            Berat {kg(quote.totalWeightKg)}, ditagih {kg(quote.chargeableKg)}
                            {quote.weightRule ? ` (${quote.weightRule})` : ''}
                          </span>
                        </dt>
                        <dd className="font-medium">{formatIdr(quote.cargoAdjustmentIdr)}</dd>
                      </div>
                    )}
                    {!!quote.repackFeeIdr && (
                      <div className="flex justify-between gap-3">
                        <dt className="text-ink-700">Biaya repack</dt>
                        <dd className="font-medium">{formatIdr(quote.repackFeeIdr)}</dd>
                      </div>
                    )}
                    <div className="flex justify-between gap-3 items-baseline border-t border-ink-900/20 pt-3 text-base">
                      <dt className="font-semibold text-ink-900">Total</dt>
                      <dd className="whitespace-nowrap font-serif text-2xl font-bold tabular-nums text-ink-900">{formatIdr(quote.totalIdr)}</dd>
                    </div>
                  </dl>
                )}
                {quote && quote.cargoAdjustmentIdr > 0 && (
                  <p className="mt-3 text-[13px] leading-relaxed text-ink-700">
                    Ongkir kargo dihitung dari total berat pesanan{quote.weightRule ? `, ${quote.weightRule}` : ''}. Masih ada ruang {kg(Math.max(0, quote.chargeableKg - quote.totalWeightKg))} tanpa tambahan ongkir.{' '}
                    <Link to="/toko" className="font-medium underline">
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
              <p className="text-[13px] leading-relaxed text-ink-600">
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
