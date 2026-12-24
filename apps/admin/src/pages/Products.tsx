import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Alert, Button, Card, Input, PageLoader, api, cx, errorMessage, publicStorageUrl, useAuth } from '@sora/client';
import {
  formatIdr,
  hasPermission,
  PRODUCT_LISTING_STATUS_LABELS,
  SHOP_CATEGORY_LABELS,
  type ProductListingStatus,
  type ShopCategory,
} from '@sora/shared';
import { useApi } from '../useApi';
import { captureBookmarkHref } from '../lib/captureBookmark';

export interface AdminProduct {
  id: string;
  name: string;
  originalName: string;
  slug: string;
  description: string;
  shopCategory: ShopCategory;
  category: string;
  storeName: string;
  sourceUrl: string | null;
  sourceType: 'online' | 'offline';
  domesticShippingJpy: number;
  imagePaths: string[];
  variants: {
    id: string;
    label: string;
    priceJpy: number;
    weightKg: number;
    lengthCm?: number | null;
    widthCm?: number | null;
    heightCm?: number | null;
    stock: number | null;
    /** One value per optionNames entry ("Hitam", "M"); empty for simple variants. */
    options: string[];
    /** This variant's own photos; empty = product photos. */
    imagePaths: string[];
    priceIdr: number | null;
    billableKg?: number;
  }[];
  optionNames: string[];
  adminNotes: string;
  featured: boolean;
  allowHemat?: boolean;
  status: ProductListingStatus;
  fieldSources: Record<string, 'marketplace' | 'ai' | 'manual' | undefined>;
  ai: { prohibitedRisk: 'none' | 'check' | 'likely'; prohibitedNote: string; confidence: string; notes: string; model: string } | null;
  importNotes: string[];
  problems: string[];
  updatedAt: string;
  lastCheckedAt: string | null;
}

export const LISTING_TONE: Record<ProductListingStatus, string> = {
  draft: 'bg-ink-100 text-ink-700',
  published: 'bg-emerald-50 text-emerald-800',
  sold_out: 'bg-amber-50 text-amber-800',
  archived: 'bg-ink-100 text-ink-500',
};

const STALE_DAYS = 7;

export function isStale(p: Pick<AdminProduct, 'lastCheckedAt' | 'status'>) {
  if (p.status !== 'published' || !p.lastCheckedAt) return false;
  return Date.now() - new Date(p.lastCheckedAt).getTime() > STALE_DAYS * 86_400_000;
}

/** Bookmark that sends the product page open in the admin's browser (Amazon, Rakuten, … block our server). */
function CaptureBookmark() {
  const href = useMemo(() => captureBookmarkHref(window.location.origin), []);
  const ref = useRef<HTMLAnchorElement>(null);
  // React refuses javascript: URLs in href, so set it on the element directly
  useEffect(() => {
    ref.current?.setAttribute('href', href);
  }, [href]);
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-2 rounded-xl bg-brand-50 p-4 text-sm text-ink-700">
      <p className="font-semibold text-ink-900">Amazon, Rakuten, dan toko lain memblokir pengambilan dari server? Pakai tombol "Kirim ke Sora".</p>
      <ol className="list-decimal space-y-1 pl-5">
        <li>
          Tampilkan bookmark bar di Chrome (Ctrl+Shift+B), lalu <strong>seret</strong> tombol ini ke bookmark bar:{' '}
          <a
            ref={ref}
            onClick={(e) => e.preventDefault()}
            className="ml-1 inline-block cursor-grab rounded-lg bg-brand-600 px-3 py-1 font-semibold text-white"
            title="Seret ke bookmark bar"
          >
            Kirim ke Sora
          </a>
        </li>
        <li>Buka halaman produk di Amazon, Rakuten, Mercari, Yodobashi, dll. (login admin di browser yang sama).</li>
        <li>Klik bookmark "Kirim ke Sora". Tab admin terbuka dan draft produk dibuat otomatis dengan foto, harga, dan isian AI.</li>
      </ol>
      <p className="text-xs text-ink-500">
        Di HP atau tidak bisa diseret? Buat bookmark baru, lalu tempel kode ini sebagai URL-nya:{' '}
        <button
          type="button"
          className="text-brand-700 underline"
          onClick={() => {
            void navigator.clipboard.writeText(href).then(() => setCopied(true));
          }}
        >
          {copied ? 'Kode tersalin' : 'Salin kode bookmark'}
        </button>
      </p>
    </div>
  );
}

function AddProduct() {
  const navigate = useNavigate();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState<'link' | 'manual' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function importLink(e: FormEvent) {
    e.preventDefault();
    setBusy('link');
    setError(null);
    try {
      const p = await api<AdminProduct>('/admin/products/import', { body: { url } });
      navigate(`/products/${p.id}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function manual() {
    setBusy('manual');
    setError(null);
    try {
      const p = await api<AdminProduct>('/admin/products', { body: {} });
      navigate(`/products/${p.id}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card className="space-y-4">
      <div>
        <h2 className="font-semibold">Tambah produk</h2>
        <p className="text-sm text-ink-600">
          Tempel link produk dari marketplace Jepang. Sistem mengambil nama, foto, dan harga, lalu AI melengkapi berat, kategori, dan deskripsi bahasa
          Indonesia. Hasilnya disimpan sebagai draft untuk Anda periksa.
        </p>
      </div>
      <form onSubmit={importLink} className="flex flex-col gap-2 sm:flex-row">
        <Input
          type="url"
          required
          placeholder="https://item.rakuten.co.jp/… atau https://jp.mercari.com/item/…"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          aria-label="Link produk"
        />
        <Button type="submit" loading={busy === 'link'} disabled={!!busy} className="sm:w-48">
          {busy === 'link' ? 'Mengambil data…' : 'Ambil dari link'}
        </Button>
      </form>
      {busy === 'link' && <p className="text-sm text-ink-500">Biasanya 10 sampai 40 detik: mengunduh foto dan menjalankan AI.</p>}
      <CaptureBookmark />
      <div className="flex flex-wrap items-center gap-3 border-t border-ink-100 pt-4 text-sm">
        <span className="text-ink-600">Barang dari toko offline (Daiso, Mode Off, dll.)?</span>
        <Button variant="secondary" size="sm" onClick={manual} loading={busy === 'manual'} disabled={!!busy}>
          Tambah manual dengan foto
        </Button>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
    </Card>
  );
}

/** Admin list tabs: what shoppers see now, what is still being prepared, and what was taken down. */
const PRODUCT_TABS = [
  { id: 'live', label: 'Live di etalase', statuses: ['published', 'sold_out'], empty: 'Belum ada produk yang tayang di etalase.' },
  { id: 'draft', label: 'Draft', statuses: ['draft'], empty: 'Tidak ada draft. Produk baru dari link atau bookmark masuk ke sini dulu.' },
  { id: 'archived', label: 'Arsip', statuses: ['archived'], empty: 'Belum ada produk yang diarsipkan.' },
] as const satisfies readonly { id: string; label: string; statuses: readonly ProductListingStatus[]; empty: string }[];
type ProductTab = (typeof PRODUCT_TABS)[number]['id'];

/** Products list URL opened on the tab that holds a product with this status. */
export function productsListPath(status: ProductListingStatus) {
  const t = PRODUCT_TABS.find((x) => (x.statuses as readonly ProductListingStatus[]).includes(status));
  return !t || t.id === 'live' ? '/products' : `/products?tab=${t.id}`;
}

export function ProductsPage() {
  const { role } = useAuth();
  const canWrite = hasPermission(role, 'products.write');
  const { data, loading, error } = useApi<{ products: AdminProduct[] }>('/admin/products');
  const [params, setParams] = useSearchParams();
  const tabParam = params.get('tab');
  const tab: ProductTab = PRODUCT_TABS.some((t) => t.id === tabParam) ? (tabParam as ProductTab) : 'live';
  const activeTab = PRODUCT_TABS.find((t) => t.id === tab)!;
  const [staleOnly, setStaleOnly] = useState(false);
  const [search, setSearch] = useState('');

  const counts = useMemo(() => {
    const all = data?.products ?? [];
    return Object.fromEntries(
      PRODUCT_TABS.map((t) => [t.id, all.filter((p) => (t.statuses as readonly ProductListingStatus[]).includes(p.status)).length]),
    ) as Record<ProductTab, number>;
  }, [data]);
  const staleCount = useMemo(() => (data?.products ?? []).filter(isStale).length, [data]);

  const list = useMemo(() => {
    const s = search.trim().toLowerCase();
    const statuses: readonly ProductListingStatus[] = activeTab.statuses;
    return (data?.products ?? []).filter((p) => {
      if (!statuses.includes(p.status)) return false;
      if (tab === 'live' && staleOnly && !isStale(p)) return false;
      if (s && !`${p.name} ${p.originalName} ${p.storeName}`.toLowerCase().includes(s)) return false;
      return true;
    });
  }, [data, activeTab, tab, staleOnly, search]);

  function selectTab(id: ProductTab) {
    setParams(id === 'live' ? {} : { tab: id }, { replace: true });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Produk Toko</h1>
          <p className="text-sm text-ink-600">Barang yang tampil di etalase sorajastip.id/toko. Harga dihitung otomatis dari setting harga dan kargo.</p>
        </div>
      </div>
      {canWrite && <AddProduct />}
      <div className="flex flex-wrap gap-2 border-b border-ink-100" role="tablist" aria-label="Status produk">
        {PRODUCT_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => selectTab(t.id)}
            className={cx(
              '-mb-px border-b-2 px-3 py-2 text-sm font-medium',
              tab === t.id ? 'border-brand-700 text-brand-700' : 'border-transparent text-ink-600 hover:text-ink-900',
            )}
          >
            {t.label}
            <span className={cx('ml-2 rounded-full px-2 py-0.5 text-xs', tab === t.id ? 'bg-brand-50 text-brand-700' : 'bg-ink-100 text-ink-600')}>
              {loading ? '…' : counts[t.id]}
            </span>
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Input className="sm:max-w-sm" placeholder="Cari nama atau toko" value={search} onChange={(e) => setSearch(e.target.value)} />
        {tab === 'live' && (
          <label className="flex items-center gap-2 text-sm text-ink-700">
            <input type="checkbox" checked={staleOnly} onChange={(e) => setStaleOnly(e.target.checked)} />
            Hanya yang perlu dicek ulang (&gt; {STALE_DAYS} hari){staleCount > 0 && ` · ${staleCount}`}
          </label>
        )}
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {loading ? (
        <PageLoader />
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-ink-100">
          <table className="min-w-full text-sm">
            <thead className="bg-ink-50 text-left text-xs uppercase tracking-wide text-ink-500">
              <tr>
                <th className="px-4 py-3">Produk</th>
                <th className="px-4 py-3">Toko</th>
                <th className="px-4 py-3">Harga</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {list.map((p) => {
                const prices = p.variants.map((v) => v.priceIdr).filter((n): n is number => n != null);
                const thumb = p.imagePaths[0] ?? p.variants.find((v) => v.imagePaths?.length)?.imagePaths[0];
                return (
                  <tr key={p.id} className="hover:bg-ink-50">
                    <td className="px-4 py-3">
                      <Link to={`/products/${p.id}`} className="flex items-center gap-3">
                        {thumb ? (
                          <img src={publicStorageUrl(thumb)} alt="" className="h-12 w-12 flex-none rounded-lg object-cover ring-1 ring-ink-100" loading="lazy" />
                        ) : (
                          <span className="flex h-12 w-12 flex-none items-center justify-center rounded-lg bg-ink-100 text-[10px] text-ink-500">tanpa foto</span>
                        )}
                        <span>
                          <span className="block font-medium text-brand-700 hover:underline">{p.name || '(belum ada nama)'}</span>
                          <span className="block text-xs text-ink-500">
                            {SHOP_CATEGORY_LABELS[p.shopCategory]}
                            {p.variants.length > 1 && ` · ${p.variants.length} varian`}
                          </span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-ink-700">{p.storeName || '-'}</td>
                    <td className="whitespace-nowrap px-4 py-3">{prices.length ? formatIdr(Math.min(...prices)) : <span className="text-ink-400">belum lengkap</span>}</td>
                    <td className="px-4 py-3">
                      <span className={cx('rounded-full px-2.5 py-1 text-xs font-semibold', LISTING_TONE[p.status])}>{PRODUCT_LISTING_STATUS_LABELS[p.status]}</span>
                      {isStale(p) && <span className="ml-2 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">Perlu dicek</span>}
                      {p.ai?.prohibitedRisk && p.ai.prohibitedRisk !== 'none' && (
                        <span className="ml-2 rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">Cek larangan</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {list.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-ink-500">
                    {search.trim() || (tab === 'live' && staleOnly) ? 'Tidak ada produk yang cocok.' : activeTab.empty}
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

export function SourceTag({ source }: { source?: 'marketplace' | 'ai' | 'manual' }) {
  if (!source) return null;
  const tone = source === 'ai' ? 'bg-violet-50 text-violet-700' : source === 'marketplace' ? 'bg-sky-50 text-sky-700' : 'bg-ink-100 text-ink-600';
  const label = source === 'ai' ? 'AI, mohon cek' : source === 'marketplace' ? 'dari toko' : 'manual';
  return <span className={cx('ml-2 rounded-full px-2 py-0.5 text-[11px] font-semibold', tone)}>{label}</span>;
}

