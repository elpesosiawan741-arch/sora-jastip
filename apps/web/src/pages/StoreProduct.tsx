import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Alert, Button, Spinner, api, cx, errorMessage, publicStorageUrl } from '@sora/client';
import { formatIdr, SHOP_CATEGORY_LABELS, type StoreProductDetail } from '@sora/shared';
import { SiteHeader } from '../components/SiteHeader';
import { SiteFooter } from '../components/SiteFooter';
import { WhatsAppFloat } from '../components/WhatsAppFloat';
import { cart, MAX_QTY } from '../store/cart';

export function StoreProductPage() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const [p, setP] = useState<StoreProductDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [photo, setPhoto] = useState(0);
  const [variantId, setVariantId] = useState('');
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    setP(null);
    setError(null);
    api<StoreProductDetail>(`/store/products/${encodeURIComponent(slug)}`, { auth: false })
      .then((d) => {
        setP(d);
        setPhoto(0);
        setVariantId((d.variants.find((v) => v.available) ?? d.variants[0])?.id ?? '');
        document.title = `${d.name} · Toko Sora Jastip`;
        if (d.slug !== slug) navigate(`/toko/${d.slug}`, { replace: true });
      })
      .catch((e) => setError(errorMessage(e)));
  }, [slug, navigate]);

  const variant = p?.variants.find((v) => v.id === variantId) ?? p?.variants[0];
  const maxQty = Math.min(MAX_QTY, variant?.stockLeft ?? MAX_QTY);

  function addToCart(goToCart: boolean) {
    if (!p || !variant) return;
    cart.add({
      productId: p.id,
      variantId: variant.id,
      quantity: qty,
      slug: p.slug,
      name: p.name,
      variantLabel: p.variants.length > 1 ? variant.label : '',
      imagePath: p.imagePaths[0] ?? null,
      priceIdr: variant.priceIdr,
    });
    if (goToCart) navigate('/keranjang');
    else setAdded(true);
  }

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <Link to="/toko" className="text-sm text-brand-700 hover:underline">
          ← Kembali ke Toko
        </Link>
        {error && (
          <Alert tone="error" className="mt-6">
            {error}
          </Alert>
        )}
        {!p && !error && (
          <div className="flex justify-center py-20">
            <Spinner className="h-8 w-8 text-brand-700" />
          </div>
        )}
        {p && variant && (
          <div className="mt-6 grid gap-8 lg:grid-cols-2 lg:gap-12">
            <div>
              <div className="aspect-square overflow-hidden rounded-2xl bg-ink-50 ring-1 ring-ink-100">
                {p.imagePaths[photo] && <img src={publicStorageUrl(p.imagePaths[photo]!)} alt={p.name} className="h-full w-full object-contain" />}
              </div>
              {p.imagePaths.length > 1 && (
                <div className="mt-3 flex gap-2 overflow-x-auto">
                  {p.imagePaths.map((path, i) => (
                    <button
                      key={path}
                      type="button"
                      onClick={() => setPhoto(i)}
                      className={cx('h-16 w-16 flex-none overflow-hidden rounded-lg ring-2', i === photo ? 'ring-brand-600' : 'ring-transparent')}
                      aria-label={`Foto ${i + 1}`}
                    >
                      <img src={publicStorageUrl(path)} alt="" className="h-full w-full object-cover" loading="lazy" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <p className="text-sm text-ink-500">
                {SHOP_CATEGORY_LABELS[p.shopCategory]}
                {p.storeName && ` · dibeli dari ${p.storeName}`}
              </p>
              <h1 className="mt-2 text-2xl font-bold leading-snug tracking-tight text-ink-900 sm:text-3xl">{p.name}</h1>
              <p className="mt-4 text-3xl font-extrabold text-brand-800">{formatIdr(variant.priceIdr)}</p>
              <p className="mt-1 text-sm text-ink-600">Sudah termasuk harga barang, jasa titip, dan ongkir kargo ke Indonesia.</p>

              {p.variants.length > 1 && (
                <fieldset className="mt-6">
                  <legend className="text-sm font-semibold text-ink-900">Pilih varian</legend>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {p.variants.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        disabled={!v.available}
                        onClick={() => {
                          setVariantId(v.id);
                          setQty(1);
                          setAdded(false);
                        }}
                        className={cx(
                          'rounded-xl px-3.5 py-2 text-sm ring-1 disabled:cursor-not-allowed disabled:opacity-40',
                          v.id === variant.id ? 'bg-brand-50 font-semibold text-brand-800 ring-2 ring-brand-600' : 'text-ink-800 ring-ink-200 hover:bg-ink-50',
                        )}
                      >
                        {v.label}
                        {!v.available && ' (habis)'}
                      </button>
                    ))}
                  </div>
                </fieldset>
              )}

              {variant.available ? (
                <>
                  <div className="mt-6 flex items-center gap-3">
                    <span className="text-sm font-semibold text-ink-900">Jumlah</span>
                    <div className="inline-flex items-center rounded-xl ring-1 ring-ink-200">
                      <button type="button" className="px-3 py-2 text-lg disabled:opacity-40" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="Kurangi">
                        −
                      </button>
                      <span className="w-10 text-center font-semibold" aria-live="polite">
                        {qty}
                      </span>
                      <button type="button" className="px-3 py-2 text-lg disabled:opacity-40" onClick={() => setQty((q) => Math.min(maxQty, q + 1))} disabled={qty >= maxQty} aria-label="Tambah">
                        +
                      </button>
                    </div>
                    {variant.stockLeft != null && <span className="text-sm text-amber-700">Sisa {variant.stockLeft}</span>}
                  </div>
                  <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                    <Button size="lg" className="sm:flex-1" onClick={() => addToCart(true)}>
                      Beli sekarang
                    </Button>
                    <Button size="lg" variant="secondary" className="sm:flex-1" onClick={() => addToCart(false)}>
                      Tambah ke keranjang
                    </Button>
                  </div>
                  {added && (
                    <Alert tone="success" className="mt-4">
                      Masuk keranjang.{' '}
                      <Link to="/keranjang" className="font-semibold underline">
                        Lihat keranjang
                      </Link>
                    </Alert>
                  )}
                </>
              ) : (
                <Alert tone="warning" className="mt-6">
                  Stok sedang habis. Hubungi kami lewat WhatsApp jika ingin dicarikan.
                </Alert>
              )}

              <div className="mt-6 rounded-2xl bg-ink-50 p-4 text-sm leading-relaxed text-ink-700">
                <p>
                  <strong>Tentang ongkir:</strong> ongkir kargo dihitung {formatIdr(p.cargoTariffPerKg)}/kg dari total berat pesanan, dibulatkan ke atas per kg
                  {p.minChargeableKg > 0 && `, minimum ${p.minChargeableKg} kg per pesanan`}. Harga di atas memakai berat barang ini ({variant.billableKg.toLocaleString('id-ID')} kg
                  {variant.billableKg > variant.weightKg && ', berat volume karena kemasannya besar'}); bila
                  total keranjang belum genap per kg, selisihnya tampil di keranjang sebelum Anda membayar. Tambah barang lain supaya lebih hemat.
                </p>
                <p className="mt-2">
                  Barang dibeli setelah pembayaran terverifikasi, lalu diperiksa di gudang Jepang dan dikirim ke alamat Anda.{' '}
                  <Link to="/kebijakan/barang-terlarang" className="text-brand-700 underline">
                    Kebijakan barang terlarang
                  </Link>
                </p>
              </div>

              {p.description && (
                <div className="mt-6">
                  <h2 className="font-semibold text-ink-900">Deskripsi</h2>
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-700">{p.description}</p>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
      <SiteFooter />
      <WhatsAppFloat message={p ? `Halo Sora Jastip, saya mau tanya produk ${p.name}.` : undefined} />
    </div>
  );
}
