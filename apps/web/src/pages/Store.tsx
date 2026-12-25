import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Alert, Input, Spinner, api, buttonClass, cx, errorMessage, publicStorageUrl } from '@sora/client';
import { formatIdr, SHOP_CATEGORY_LABELS, type ShopCategory, type StoreProductCard } from '@sora/shared';
import { ShopScene } from '../components/journey/scenes';
import { SiteHeader } from '../components/SiteHeader';
import { SiteFooter } from '../components/SiteFooter';
import { WhatsAppFloat } from '../components/WhatsAppFloat';

interface Catalog {
  products: StoreProductCard[];
  categories: ShopCategory[];
}

let cached: Catalog | null = null;

export function useCatalog() {
  const [data, setData] = useState<Catalog | null>(cached);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<Catalog>('/store/products', { auth: false })
      .then((d) => {
        cached = d;
        setData(d);
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);
  return { data, error };
}

export function ProductCard({ p }: { p: StoreProductCard }) {
  return (
    <Link to={`/toko/${p.slug}`} className="group flex flex-col overflow-hidden rounded-xl bg-white transition hover:-translate-y-1 hover:shadow-lg motion-reduce:hover:translate-y-0">
      <div className="relative aspect-square overflow-hidden bg-ink-50">
        {p.imagePath && (
          <img src={publicStorageUrl(p.imagePath)} alt={p.name} className={cx('absolute inset-0 h-full w-full object-cover transition group-hover:scale-[1.02]', p.soldOut && 'opacity-50')} loading="lazy" />
        )}
        {p.soldOut && <span className="absolute left-2 top-2 rounded-full bg-ink-900/80 px-2.5 py-1 text-xs font-semibold text-white">Habis</span>}
      </div>
      <div className="flex flex-1 flex-col p-3 sm:p-4">
        <p className="line-clamp-2 text-sm font-medium leading-snug text-ink-900">{p.name}</p>
        <p className="mt-auto pt-2 text-lg font-bold tabular-nums text-ink-900">
          {p.variantCount > 1 && <span className="mr-1 text-xs font-normal text-ink-500">mulai</span>}
          {formatIdr(p.fromHematPriceIdr ?? p.fromPriceIdr)}
        </p>
        {p.fromHematPriceIdr != null && <p className="text-xs text-ink-500">kirim Hemat · Langsung {formatIdr(p.fromPriceIdr)}</p>}
        {p.variantCount > 1 && <p className="text-xs text-ink-500">{p.variantCount} pilihan</p>}
      </div>
    </Link>
  );
}

/** Prominent "can't find it? send us the link" box: shown beside the search and again below the products. */
function RequestCallout({ big = false }: { big?: boolean }) {
  return (
    <Link
      to="/akun/request-baru"
      className={cx(
        'group flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl px-4 py-4 text-white transition sm:flex-nowrap',
        big ? 'flex-col justify-center bg-shu-500 px-6 py-10 text-center hover:bg-shu-600 sm:flex-row sm:px-10 sm:text-left' : 'bg-ai hover:bg-ink-900',
      )}
    >
      <span className={cx('flex shrink-0 items-center justify-center rounded-full bg-white text-ink-900', big ? 'h-14 w-14' : 'h-11 w-11')} aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={big ? 'h-7 w-7' : 'h-5 w-5'}>
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className={cx('block', big ? 'font-serif text-2xl font-bold leading-tight sm:text-3xl' : 'text-base font-bold')}>Barang yang dicari tidak ada di toko?</span>
        <span className={cx('block', big ? 'mt-2 text-base' : 'mt-0.5 text-sm')}>
          Kirim link produk dari Amazon, Rakuten, Mercari, atau toko Jepang mana saja. Kami belikan untuk Anda.
        </span>
      </span>
      <span className={cx('inline-flex w-full shrink-0 items-center justify-center whitespace-nowrap rounded-button bg-white font-semibold text-ink-900 sm:w-auto', big ? 'min-h-12 px-6' : 'min-h-11 px-5 text-sm')}>Kirim link</span>
    </Link>
  );
}

export function StorePage() {
  const { data, error } = useCatalog();
  const [params, setParams] = useSearchParams();
  const category = params.get('kategori') as ShopCategory | null;
  const [search, setSearch] = useState('');

  useEffect(() => {
    document.title = 'Toko · Sora Jastip';
  }, []);

  const list = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (data?.products ?? []).filter((p) => (!category || p.shopCategory === category) && (!s || p.name.toLowerCase().includes(s)));
  }, [data, category, search]);

  return (
    <div className="flex min-h-screen flex-col bg-washi">
      <SiteHeader />
      <section className="overflow-hidden bg-kinari">
        <div className="relative mx-auto max-w-6xl px-4 pb-8 pt-10 sm:px-6 sm:pt-14">
          <div className="pointer-events-none absolute -right-8 bottom-0 hidden w-[400px] lg:block [&>svg]:-mb-[68px] [&>svg]:-mt-[110px] [&>svg]:overflow-visible">
            <ShopScene />
          </div>
          <div className="relative lg:max-w-[640px]">
            <h1 className="text-4xl font-bold leading-tight text-ink-900 sm:text-5xl">Toko Sora Jastip</h1>
            <p className="mt-3 max-w-xl leading-relaxed text-ink-700">
              Barang pilihan dari marketplace dan toko di Jepang. Harga sudah termasuk pembelian, jasa, dan ongkir ke Indonesia. Tinggal klik beli.
            </p>
            <div className="mt-6 grid gap-4">
              <Input type="search" placeholder="Cari produk" value={search} onChange={(e) => setSearch(e.target.value)} className="h-12 px-4" aria-label="Cari produk" />
              <RequestCallout />
            </div>
          </div>
          {data && data.categories.length > 1 && (
            <div className="relative mt-5 flex flex-wrap gap-2 lg:max-w-[640px]" role="list" aria-label="Kategori">
              <button
                type="button"
                onClick={() => setParams({})}
                className={cx('min-h-10 rounded-full px-4 text-sm font-medium', !category ? 'bg-ink-900 text-white' : 'bg-white text-ink-800 hover:bg-washi')}
              >
                Semua
              </button>
              {data.categories.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setParams({ kategori: c })}
                  className={cx('min-h-10 rounded-full px-4 text-sm font-medium', category === c ? 'bg-ink-900 text-white' : 'bg-white text-ink-800 hover:bg-washi')}
                >
                  {SHOP_CATEGORY_LABELS[c]}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        {error && <Alert tone="error">{error}</Alert>}
        {!data && !error && (
          <div className="flex justify-center py-20">
            <Spinner className="h-8 w-8 text-brand-700" />
          </div>
        )}
        {data && list.length === 0 && (
          <div className="rounded-xl bg-white px-6 py-14 text-center">
            <p className="font-semibold text-ink-900">{data.products.length === 0 ? 'Etalase sedang disiapkan' : 'Produk tidak ditemukan'}</p>
            <p className="mt-2 text-sm text-ink-600">Anda tetap bisa titip beli barang apa saja dari Jepang dengan mengirim link produknya.</p>
            <Link to="/akun/request-baru" className={cx(buttonClass('primary'), 'mt-5')}>
              Kirim Request Produk
            </Link>
          </div>
        )}
        {list.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
            {list.map((p) => (
              <ProductCard key={p.id} p={p} />
            ))}
          </div>
        )}
        {list.length > 0 && (
          <div className="mt-10">
            <RequestCallout big />
          </div>
        )}
      </main>
      <SiteFooter />
      <WhatsAppFloat />
    </div>
  );
}
