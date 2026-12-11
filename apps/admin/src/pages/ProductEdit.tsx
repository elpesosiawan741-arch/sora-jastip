import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { doc } from 'firebase/firestore';
import { ref, uploadBytes } from 'firebase/storage';
import { Alert, Button, Card, Field, Input, PageLoader, Select, TextArea, api, cx, errorMessage, fb, publicStorageUrl, useAuth, useDocument } from '@sora/client';
import {
  formatDateTime,
  formatIdr,
  hasPermission,
  PRODUCT_LISTING_STATUS_LABELS,
  SHOP_CATEGORIES,
  SHOP_CATEGORY_LABELS,
  type ProductListingStatus,
  type ShopCategory,
} from '@sora/shared';
import { useApi } from '../useApi';
import { LISTING_TONE, SourceTag, isStale, type AdminProduct } from './Products';

type Variant = AdminProduct['variants'][number];

interface Form {
  name: string;
  description: string;
  shopCategory: ShopCategory;
  category: string;
  storeName: string;
  sourceUrl: string;
  sourceType: 'online' | 'offline';
  domesticShippingJpy: number;
  imagePaths: string[];
  variants: Variant[];
  adminNotes: string;
  featured: boolean;
}

function toForm(p: AdminProduct): Form {
  return {
    name: p.name,
    description: p.description,
    shopCategory: p.shopCategory,
    category: p.category,
    storeName: p.storeName,
    sourceUrl: p.sourceUrl ?? '',
    sourceType: p.sourceType,
    domesticShippingJpy: p.domesticShippingJpy,
    imagePaths: [...p.imagePaths],
    variants: p.variants.map((v) => ({ ...v })),
    adminNotes: p.adminNotes,
    featured: p.featured,
  };
}

const num = (s: string) => (s.trim() === '' ? NaN : Number(s));
/** Size inputs: empty or 0 = not filled in (null). */
const cm = (n: number | null | undefined) => (n != null && Number.isFinite(n) && n > 0 ? n : null);
const SIZE_FIELDS = [
  ['lengthCm', 'Panjang cm'],
  ['widthCm', 'Lebar cm'],
  ['heightCm', 'Tinggi cm'],
] as const;

export function ProductEditPage() {
  const { id = '' } = useParams();
  const { role } = useAuth();
  const canWrite = hasPermission(role, 'products.write');
  const res = useApi<AdminProduct>(`/admin/products/${id}`);
  const pricing = useApi<{ value: { categoryRules: { category: string; label: string }[] } }>(hasPermission(role, 'pricing.read') ? '/admin/settings/pricing' : null);
  const general = useDocument<{ value: { customerSiteUrl?: string } }>(doc(fb().db, 'settings', 'general'), []);
  const [form, setForm] = useState<Form | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ priceIdr: number | null; billableKg: number }[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const product = res.data;
  useEffect(() => {
    if (product) {
      setForm(toForm(product));
      setDirty(false);
    }
  }, [product]);

  // live price preview while editing
  const previewKey = form ? JSON.stringify([form.domesticShippingJpy, form.category, form.variants.map((v) => [v.priceJpy, v.weightKg, v.lengthCm, v.widthCm, v.heightCm])]) : '';
  useEffect(() => {
    if (!form) return;
    const t = setTimeout(() => {
      api<{ prices: { priceIdr: number | null; billableKg: number }[] }>('/admin/products/price-preview', {
        body: {
          domesticShippingJpy: Number.isFinite(form.domesticShippingJpy) ? form.domesticShippingJpy : 0,
          category: form.category,
          variants: form.variants.map((v) => ({
            priceJpy: Number.isFinite(v.priceJpy) ? v.priceJpy : 0,
            weightKg: Number.isFinite(v.weightKg) ? v.weightKg : 0,
            lengthCm: cm(v.lengthCm),
            widthCm: cm(v.widthCm),
            heightCm: cm(v.heightCm),
          })),
        },
      })
        .then((r) => setPreview(r.prices))
        .catch(() => setPreview([]));
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey]);

  if (res.loading && !form) return <PageLoader />;
  if (res.error) return <Alert tone="error">{res.error}</Alert>;
  if (!product || !form) return null;

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm({ ...form, [k]: v });
    setDirty(true);
  };
  const setVariant = (i: number, patch: Partial<Variant>) => set('variants', form.variants.map((v, j) => (j === i ? { ...v, ...patch } : v)));
  const src = product.fieldSources;
  const siteUrl = general.data?.value.customerSiteUrl?.replace(/\/$/, '');

  async function run(label: string, fn: () => Promise<AdminProduct>, ok: string) {
    setBusy(label);
    setError(null);
    setNotice(null);
    try {
      res.setData(await fn());
      setNotice(ok);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const save = () =>
    run(
      'save',
      () =>
        api<AdminProduct>(`/admin/products/${id}`, {
          method: 'PATCH',
          body: {
            ...form,
            sourceUrl: form.sourceUrl.trim() || null,
            domesticShippingJpy: Number.isFinite(form.domesticShippingJpy) ? form.domesticShippingJpy : 0,
            variants: form.variants.map((v) => ({
              id: v.id,
              label: v.label,
              priceJpy: Number.isFinite(v.priceJpy) ? v.priceJpy : 0,
              weightKg: Number.isFinite(v.weightKg) ? v.weightKg : 0,
              lengthCm: cm(v.lengthCm),
              widthCm: cm(v.widthCm),
              heightCm: cm(v.heightCm),
              stock: v.stock == null || !Number.isFinite(v.stock) ? null : v.stock,
            })),
          },
        }),
      'Perubahan disimpan.',
    );

  const setStatus = (status: ProductListingStatus) =>
    run(status, () => api<AdminProduct>(`/admin/products/${id}/status`, { body: { status } }), `Status: ${PRODUCT_LISTING_STATUS_LABELS[status]}.`);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy('upload');
    setError(null);
    try {
      const added: string[] = [];
      for (const file of Array.from(files).slice(0, 10 - form!.imagePaths.length)) {
        if (!file.type.startsWith('image/')) continue;
        const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5);
        const path = `products/${id}/${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}.${ext}`;
        await uploadBytes(ref(fb().storage, path), file, { contentType: file.type });
        added.push(path);
      }
      set('imagePaths', [...form!.imagePaths, ...added]);
      setNotice('Foto diunggah. Klik Simpan agar tersimpan di produk.');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const risk = product.ai?.prohibitedRisk;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/products" className="text-sm text-brand-700 hover:underline">
            ← Produk Toko
          </Link>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">{product.name || 'Produk baru'}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-600">
            <span className={cx('rounded-full px-2.5 py-1 text-xs font-semibold', LISTING_TONE[product.status])}>{PRODUCT_LISTING_STATUS_LABELS[product.status]}</span>
            {isStale(product) && <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">Perlu dicek ulang harga dan stok</span>}
            <span>Terakhir dicek {product.lastCheckedAt ? formatDateTime(product.lastCheckedAt) : '-'}</span>
            {product.status !== 'draft' && siteUrl && (
              <a href={`${siteUrl}/toko/${product.slug}`} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">
                Lihat di toko ↗
              </a>
            )}
          </div>
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2">
            {product.status !== 'published' && (
              <Button onClick={() => setStatus('published')} loading={busy === 'published'} disabled={!!busy || dirty || product.problems.length > 0}>
                Tayangkan
              </Button>
            )}
            {product.status === 'published' && (
              <Button variant="secondary" onClick={() => setStatus('sold_out')} loading={busy === 'sold_out'} disabled={!!busy}>
                Tandai habis
              </Button>
            )}
            {product.status !== 'draft' && product.status !== 'archived' && (
              <Button variant="secondary" onClick={() => setStatus('draft')} loading={busy === 'draft'} disabled={!!busy}>
                Turunkan ke draft
              </Button>
            )}
            {product.status !== 'archived' && (
              <Button variant="ghost" onClick={() => setStatus('archived')} loading={busy === 'archived'} disabled={!!busy}>
                Arsipkan
              </Button>
            )}
          </div>
        )}
      </div>

      {dirty && product.status !== 'published' && product.problems.length === 0 && <Alert tone="info">Simpan perubahan dulu sebelum menayangkan.</Alert>}
      {product.problems.length > 0 && (
        <Alert tone="warning">
          Belum bisa ditayangkan: {product.problems.join('; ')}.
        </Alert>
      )}
      {risk && risk !== 'none' && (
        <Alert tone={risk === 'likely' ? 'error' : 'warning'}>
          <strong>{risk === 'likely' ? 'Kemungkinan barang terlarang/terbatas.' : 'Perlu dicek: mungkin termasuk barang terbatas.'}</strong> {product.ai?.prohibitedNote}
        </Alert>
      )}
      {(product.importNotes.length > 0 || product.ai?.notes) && (
        <Alert tone="info">
          <ul className="list-disc space-y-1 pl-4">
            {product.importNotes.map((n) => (
              <li key={n}>{n}</li>
            ))}
            {product.ai?.notes && <li>Catatan AI: {product.ai.notes}</li>}
          </ul>
        </Alert>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="space-y-5 lg:col-span-3">
          <Card className="space-y-4">
            <h2 className="font-semibold">Info produk</h2>
            <Field label="Nama di toko" hint={product.originalName ? `Nama asli: ${product.originalName}` : undefined}>
              <div className="mb-1 text-xs">
                <SourceTag source={src.name} />
              </div>
              <Input value={form.name} onChange={(e) => set('name', e.target.value)} disabled={!canWrite} maxLength={200} />
            </Field>
            <Field label="Deskripsi">
              <div className="mb-1 text-xs">
                <SourceTag source={src.description} />
              </div>
              <TextArea rows={5} value={form.description} onChange={(e) => set('description', e.target.value)} disabled={!canWrite} maxLength={5000} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Kategori toko">
                <div className="mb-1 text-xs">
                  <SourceTag source={src.shopCategory} />
                </div>
                <Select value={form.shopCategory} onChange={(e) => set('shopCategory', e.target.value as ShopCategory)} disabled={!canWrite}>
                  {SHOP_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {SHOP_CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Kategori harga (markup khusus)" hint="Kosong = tier markup biasa">
                <Select value={form.category} onChange={(e) => set('category', e.target.value)} disabled={!canWrite}>
                  <option value="">Tier biasa</option>
                  {(pricing.data?.value.categoryRules ?? []).map((r) => (
                    <option key={r.category} value={r.category}>
                      {r.label}
                    </option>
                  ))}
                  {form.category && !(pricing.data?.value.categoryRules ?? []).some((r) => r.category === form.category) && <option value={form.category}>{form.category}</option>}
                </Select>
              </Field>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.featured} onChange={(e) => set('featured', e.target.checked)} disabled={!canWrite} />
              Tampilkan di "Produk pilihan" halaman depan
            </label>
          </Card>

          <Card className="space-y-4">
            <div>
              <h2 className="font-semibold">
                Varian dan harga
                <SourceTag source={src.priceJpy} />
              </h2>
              <p className="text-sm text-ink-600">
                Harga total = harga JPY × kurs + markup + ongkir domestik + kargo sesuai berat. Kargo memakai yang lebih besar antara berat asli dan berat volume (P×L×T ÷ pembagi di Setting Kargo), sama seperti pesanan biasa. Ukuran kosong = hanya berat asli. Stok kosong = tidak dibatasi (dibeli saat ada pesanan); isi 1 untuk
                barang bekas atau satu-satunya.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[54rem] text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-ink-500">
                  <tr>
                    <th className="py-2 pr-2">Varian</th>
                    <th className="px-2 py-2">Harga JPY</th>
                    <th className="px-2 py-2">
                      Berat kg <SourceTag source={src.weightKg} />
                    </th>
                    <th className="px-2 py-2">
                      Ukuran kemasan cm (P×L×T) <SourceTag source={src.sizeCm} />
                    </th>
                    <th className="px-2 py-2">Stok</th>
                    <th className="px-2 py-2">Harga di toko</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {form.variants.map((v, i) => (
                    <tr key={v.id} className="align-top">
                      <td className="py-1.5 pr-2">
                        <Input value={v.label} onChange={(e) => setVariant(i, { label: e.target.value })} disabled={!canWrite} aria-label="Nama varian" className="min-w-32" />
                      </td>
                      <td className="px-2 py-1.5">
                        <Input type="number" min={0} value={Number.isFinite(v.priceJpy) ? v.priceJpy || '' : ''} onChange={(e) => setVariant(i, { priceJpy: num(e.target.value) })} disabled={!canWrite} aria-label="Harga JPY" className="w-28 min-w-[7rem]" />
                      </td>
                      <td className="px-2 py-1.5">
                        <Input type="number" min={0} step="0.01" value={Number.isFinite(v.weightKg) ? v.weightKg || '' : ''} onChange={(e) => setVariant(i, { weightKg: num(e.target.value) })} disabled={!canWrite} aria-label="Berat kg" className="w-24 min-w-[6rem]" />
                      </td>
                      <td className="px-2 py-1.5">
                        <div className="flex items-center gap-1">
                          {SIZE_FIELDS.map(([k, label], j) => (
                            <span key={k} className="flex items-center gap-1">
                              {j > 0 && <span className="text-ink-400">×</span>}
                              <Input
                                type="number"
                                min={0}
                                step="0.1"
                                value={v[k] != null && Number.isFinite(v[k]) ? v[k]! || '' : ''}
                                onChange={(e) => setVariant(i, { [k]: e.target.value === '' ? null : num(e.target.value) })}
                                disabled={!canWrite}
                                aria-label={label}
                                className="w-20 min-w-[5rem] px-2"
                              />
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-2 py-1.5">
                        <Input
                          type="number"
                          min={0}
                          placeholder="∞"
                          value={v.stock == null || !Number.isFinite(v.stock) ? '' : v.stock}
                          onChange={(e) => setVariant(i, { stock: e.target.value === '' ? null : num(e.target.value) })}
                          disabled={!canWrite}
                          aria-label="Stok"
                          className="w-20 min-w-[5rem] px-2"
                        />
                      </td>
                      <td className="whitespace-nowrap px-2 py-3">
                        <div className="font-semibold">{preview[i]?.priceIdr != null ? formatIdr(preview[i]!.priceIdr!) : <span className="font-normal text-ink-400">-</span>}</div>
                        {preview[i] && preview[i]!.billableKg > (Number.isFinite(v.weightKg) ? v.weightKg : 0) + 1e-9 && (
                          <div className="text-xs text-amber-700">Kargo dihitung {preview[i]!.billableKg.toLocaleString('id-ID')} kg (berat volume)</div>
                        )}
                      </td>
                      <td className="py-1.5">
                        {canWrite && form.variants.length > 1 && (
                          <button type="button" className="rounded-lg px-2 py-2 text-ink-500 hover:bg-ink-100" aria-label="Hapus varian" onClick={() => set('variants', form.variants.filter((_, j) => j !== i))}>
                            ✕
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {canWrite && form.variants.length < 30 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  set('variants', [
                    ...form.variants,
                    { id: `v${Date.now().toString(36)}`, label: '', priceJpy: form.variants[0]?.priceJpy ?? 0, weightKg: form.variants[0]?.weightKg ?? 0,
                      lengthCm: form.variants[0]?.lengthCm ?? null,
                      widthCm: form.variants[0]?.widthCm ?? null,
                      heightCm: form.variants[0]?.heightCm ?? null,
                      stock: null,
                      priceIdr: null,
                    },
                  ])
                }
              >
                + Tambah varian (ukuran, warna, rasa)
              </Button>
            )}
            <Field label="Ongkir domestik Jepang per barang (JPY)" hint="0 jika gratis ongkir atau dibeli langsung di toko offline">
              <Input type="number" min={0} value={Number.isFinite(form.domesticShippingJpy) ? form.domesticShippingJpy : ''} onChange={(e) => set('domesticShippingJpy', num(e.target.value))} disabled={!canWrite} className="sm:max-w-40" />
            </Field>
          </Card>
        </div>

        <div className="space-y-5 lg:col-span-2">
          <Card className="space-y-3">
            <h2 className="font-semibold">
              Foto
              <SourceTag source={src.imagePaths} />
            </h2>
            <div className="grid grid-cols-3 gap-2">
              {form.imagePaths.map((p, i) => (
                <div key={p} className="group relative">
                  <img src={publicStorageUrl(p)} alt="" className={cx('aspect-square w-full rounded-lg object-cover ring-1', i === 0 ? 'ring-2 ring-brand-600' : 'ring-ink-100')} />
                  {i === 0 && <span className="absolute left-1 top-1 rounded bg-brand-700 px-1.5 text-[10px] font-semibold text-white">Utama</span>}
                  {canWrite && (
                    <div className="absolute inset-x-1 bottom-1 flex justify-between gap-1">
                      {i > 0 && (
                        <button type="button" className="rounded bg-white/90 px-1.5 text-[11px] font-medium shadow" onClick={() => set('imagePaths', [p, ...form.imagePaths.filter((x) => x !== p)])}>
                          Jadikan utama
                        </button>
                      )}
                      <button type="button" className="ml-auto rounded bg-white/90 px-1.5 text-[11px] font-medium text-red-700 shadow" onClick={() => set('imagePaths', form.imagePaths.filter((x) => x !== p))}>
                        Hapus
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
            {canWrite && form.imagePaths.length < 10 && (
              <div>
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
                <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()} loading={busy === 'upload'} disabled={!!busy}>
                  Upload foto
                </Button>
              </div>
            )}
          </Card>

          <Card className="space-y-3">
            <h2 className="font-semibold">Lengkapi dengan AI</h2>
            <p className="text-sm text-ink-600">
              AI membaca foto dan teks yang tersimpan untuk mengisi nama, deskripsi, kategori, berat, dan harga dari label harga di foto. Isian yang sudah Anda ketik sendiri
              tidak ditimpa.
            </p>
            {canWrite && (
              <Button
                variant="secondary"
                onClick={() => run('ai', () => api<AdminProduct>(`/admin/products/${id}/ai`, { method: 'POST' }), 'AI selesai. Periksa isian bertanda "AI, mohon cek".')}
                loading={busy === 'ai'}
                disabled={!!busy || dirty}
              >
                {busy === 'ai' ? 'AI sedang membaca…' : 'Jalankan AI'}
              </Button>
            )}
            {dirty && <p className="text-xs text-ink-500">Simpan dulu agar AI membaca foto dan isian terbaru.</p>}
          </Card>

          <Card className="space-y-4">
            <h2 className="font-semibold">Sumber pembelian</h2>
            <Field label="Jenis toko">
              <Select value={form.sourceType} onChange={(e) => set('sourceType', e.target.value as Form['sourceType'])} disabled={!canWrite}>
                <option value="online">Marketplace / toko online</option>
                <option value="offline">Toko offline (beli langsung)</option>
              </Select>
            </Field>
            <Field label="Nama toko">
              <Input value={form.storeName} onChange={(e) => set('storeName', e.target.value)} disabled={!canWrite} placeholder="Daiso, Mode Off, Rakuten…" />
            </Field>
            <Field label="Link sumber" hint="Untuk tim Jepang saat membeli; tidak ditampilkan ke pelanggan">
              <Input type="url" value={form.sourceUrl} onChange={(e) => set('sourceUrl', e.target.value)} disabled={!canWrite} placeholder="https://" />
            </Field>
            {product.sourceUrl && (
              <a href={product.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="block break-all text-sm text-brand-700 hover:underline">
                Buka di toko ↗
              </a>
            )}
            <Field label="Catatan internal">
              <TextArea rows={3} value={form.adminNotes} onChange={(e) => set('adminNotes', e.target.value)} disabled={!canWrite} />
            </Field>
          </Card>
        </div>
      </div>

      {canWrite && (
        <div className="sticky bottom-0 z-10 -mx-4 flex justify-end gap-2 border-t border-ink-100 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
          {dirty && (
            <Button variant="ghost" onClick={() => { setForm(toForm(product)); setDirty(false); }} disabled={!!busy}>
              Batalkan perubahan
            </Button>
          )}
          <Button onClick={save} loading={busy === 'save'} disabled={!!busy || !dirty}>
            Simpan
          </Button>
        </div>
      )}
    </div>
  );
}
