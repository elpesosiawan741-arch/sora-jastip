import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Alert, Button, Spinner, api, cx, errorMessage, publicStorageUrl } from '@sora/client';
import { formatIdr, SHOP_CATEGORY_LABELS, type StoreProductDetail, type StoreVariantView } from '@sora/shared';
import { track } from '../analytics';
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
  /** Photo shown while hovering a colour swatch (like Amazon). */
  const [hoverPhoto, setHoverPhoto] = useState<string | null>(null);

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
  // the chosen variant's own photos, else the product's
  const photos = variant && variant.imagePaths.length ? variant.imagePaths : (p?.imagePaths ?? []);
  const shownPhoto = hoverPhoto ?? photos[photo] ?? photos[0];

  function choose(v: StoreVariantView) {
    setVariantId(v.id);
    setPhoto(0);
    setQty(1);
    setAdded(false);
  }

  /** Picking one option keeps the others when that combination exists (even sold out, so the shopper sees it is "habis"); else jumps to one in stock. */
  function pick(axis: number, value: string) {
    if (!p || !variant) return;
    const want = variant.options.map((o, k) => (k === axis ? value : o));
    const exact = p.variants.find((v) => v.options.every((o, k) => o === want[k]));
    const withValue = p.variants.filter((v) => v.options[axis] === value);
    const next = exact ?? withValue.find((v) => v.available) ?? withValue[0];
    if (next) choose(next);
  }

  function addToCart(goToCart: boolean) {
    if (!p || !variant) return;
    cart.add({
      productId: p.id,
      variantId: variant.id,
      quantity: qty,
      slug: p.slug,
      name: p.name,
      variantLabel: p.variants.length > 1 ? variant.label : '',
      imagePath: variant.imagePaths[0] ?? p.imagePaths[0] ?? null,
      priceIdr: variant.priceIdr,
    });
    track.addToCart({ id: p.id, name: p.name, variant: p.variants.length > 1 ? variant.label : '', priceIdr: variant.priceIdr, quantity: qty });
    if (goToCart) navigate('/keranjang');
    else setAdded(true);
  }

  return (
    <div className="flex min-h-screen flex-col bg-washi">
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
                {shownPhoto && <img src={publicStorageUrl(shownPhoto)} alt={p.variants.length > 1 ? `${p.name} (${variant.label})` : p.name} className="h-full w-full object-contain" />}
              </div>
              {photos.length > 1 && (
                <div className="mt-3 flex gap-2 overflow-x-auto">
                  {photos.map((path, i) => (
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
              </p>
              <h1 className="mt-2 text-2xl font-bold leading-snug tracking-tight text-ink-900 sm:text-3xl">{p.name}</h1>
              {variant.hematPriceIdr != null && p.hemat ? (
                <div className="mt-4">
                  <p className="text-3xl font-extrabold text-brand-800">{formatIdr(variant.hematPriceIdr)}</p>
                  <p className="mt-1 text-sm text-ink-700">
                    Kirim <strong>Hemat</strong>, {p.hemat.etaText}. Kirim <strong>Langsung</strong>
                    {p.langsungEtaText ? `, ${p.langsungEtaText}` : ''}: {formatIdr(variant.priceIdr)}.
                  </p>
                </div>
              ) : (
                <p className="mt-4 text-3xl font-extrabold text-brand-800">{formatIdr(variant.priceIdr)}</p>
              )}
              <p className="mt-1 text-sm text-ink-600">Sudah termasuk harga barang, jasa titip, dan ongkir kargo ke Indonesia.</p>

              {p.optionNames.length > 0 && p.variants.length > 1 && (
                <OptionPicker p={p} variant={variant} onPick={pick} onHover={setHoverPhoto} />
              )}

              {p.optionNames.length === 0 && p.variants.length > 1 && (
                <fieldset className="mt-6">
                  <legend className="text-sm font-semibold text-ink-900">Pilih varian</legend>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {p.variants.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        disabled={!v.available}
                        onClick={() => choose(v)}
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
                  {p.variants.length > 1 && p.variants.some((v) => v.available)
                    ? 'Pilihan ini sedang habis. Pilih warna atau ukuran lain, atau hubungi kami lewat WhatsApp jika ingin dicarikan.'
                    : 'Stok sedang habis. Hubungi kami lewat WhatsApp jika ingin dicarikan.'}
                </Alert>
              )}

              <div className="mt-6 rounded-2xl bg-ink-50 p-4 text-sm leading-relaxed text-ink-700">
                <p>
                  {p.hemat && (
                    <>
                      <strong>Hemat atau Langsung:</strong> dengan Hemat, barang dikeluarkan dari kardus toko dan dikemas ulang dengan rapat, jadi ongkir dihitung dari
                      berat asli ({p.hemat.weightRule}). Langsung dikirim apa adanya dan lebih cepat. Pilih cara kirim di keranjang.{' '}
                    </>
                  )}
                  <strong>Tentang ongkir:</strong> ongkir kargo dihitung {formatIdr(p.cargoTariffPerKg)}/kg dari total berat pesanan
                  {p.weightRule && `, ${p.weightRule}`}. Harga di atas memakai berat barang ini ({variant.billableKg.toLocaleString('id-ID')} kg
                  {variant.billableKg > variant.weightKg && ', berat volume karena kemasannya besar'}); bila
                  total berat keranjang perlu dibulatkan, selisihnya tampil di keranjang sebelum Anda membayar. Tambah barang lain supaya lebih hemat.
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

/**
 * Amazon-style option groups ("Warna: Hitam", then swatches; "Ukuran", then buttons). A value that has no variant
 * with the other current choices is dimmed but still clickable (it switches the other choices); sold-out is struck through.
 */
function OptionPicker({
  p,
  variant,
  onPick,
  onHover,
}: {
  p: StoreProductDetail;
  variant: StoreVariantView;
  onPick: (axis: number, value: string) => void;
  onHover: (path: string | null) => void;
}) {
  return (
    <div className="mt-6 space-y-5">
      {p.optionNames.map((name, axis) => {
        const values = [...new Set(p.variants.map((v) => v.options[axis]).filter((x): x is string => !!x))];
        const thumbs = values.map((x) => p.variants.find((v) => v.options[axis] === x && v.imagePaths.length)?.imagePaths[0] ?? null);
        // photo swatches only when every value has its own, different photo (colours); sizes stay text
        const swatches = thumbs.every(Boolean) && new Set(thumbs).size === values.length;
        return (
          <fieldset key={axis}>
            <legend className="text-sm text-ink-700">
              {name}: <span className="font-semibold text-ink-900">{variant.options[axis]}</span>
            </legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {values.map((x, i) => {
                const combo = p.variants.find((v) => v.options.every((o, k) => (k === axis ? o === x : o === variant.options[k])));
                const anyAvailable = p.variants.some((v) => v.options[axis] === x && v.available);
                const selected = variant.options[axis] === x;
                const soldOut = combo ? !combo.available : !anyAvailable;
                return (
                  <button
                    key={x}
                    type="button"
                    onClick={() => onPick(axis, x)}
                    onMouseEnter={() => swatches && onHover(thumbs[i]!)}
                    onMouseLeave={() => onHover(null)}
                    aria-pressed={selected}
                    title={soldOut ? `${x} (habis)` : x}
                    className={cx(
                      'relative rounded-xl text-sm ring-1 transition',
                      swatches ? 'h-16 w-16 overflow-hidden p-0.5' : 'px-3.5 py-2',
                      selected ? 'bg-brand-50 font-semibold text-brand-800 ring-2 ring-brand-600' : 'text-ink-800 ring-ink-200 hover:bg-ink-50',
                      !combo && !selected && 'opacity-50',
                      soldOut && !swatches && 'text-ink-400 line-through',
                    )}
                  >
                    {swatches ? (
                      <>
                        <img src={publicStorageUrl(thumbs[i]!)} alt={x} className={cx('h-full w-full rounded-lg object-cover', soldOut && 'opacity-40')} loading="lazy" />
                        {soldOut && <span className="absolute inset-x-0 bottom-0.5 text-center text-[10px] font-semibold text-ink-700">habis</span>}
                      </>
                    ) : (
                      x
                    )}
                  </button>
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}
