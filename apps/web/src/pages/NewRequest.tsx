import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ref, uploadBytes } from 'firebase/storage';
import { Alert, Button, Card, Field, Input, TextArea, api, errorMessage, fb, useAuth } from '@sora/client';
import { checkProductUrl } from '@sora/shared';
import { track } from '../analytics';

interface ItemForm {
  key: number;
  url: string;
  name: string;
  quantity: string;
  size: string;
  color: string;
  variation: string;
  notes: string;
  images: { path: string; preview: string }[];
  uploading: boolean;
}

const MAX_ITEMS = 20;
const MAX_IMAGE_MB = 5;
let keySeq = 1;
const blank = (): ItemForm => ({ key: keySeq++, url: '', name: '', quantity: '1', size: '', color: '', variation: '', notes: '', images: [], uploading: false });

export function NewRequestPage() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<ItemForm[]>([blank()]);
  const [customerNotes, setCustomerNotes] = useState('');
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const update = (key: number, patch: Partial<ItemForm>) => setItems((list) => list.map((it) => (it.key === key ? { ...it, ...patch } : it)));

  async function addImages(item: ItemForm, files: FileList | null) {
    if (!files || !user) return;
    const room = 3 - item.images.length;
    const chosen = Array.from(files).slice(0, room);
    for (const f of chosen) {
      if (!f.type.startsWith('image/')) return setError('Hanya file gambar yang bisa diunggah');
      if (f.size > MAX_IMAGE_MB * 1024 * 1024) return setError(`Ukuran gambar maksimal ${MAX_IMAGE_MB} MB`);
    }
    setError(null);
    update(item.key, { uploading: true });
    try {
      const uploaded: ItemForm['images'] = [];
      for (const f of chosen) {
        const ext = (f.name.split('.').pop() ?? 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg';
        const path = `requests/${user.uid}/${crypto.randomUUID().replace(/-/g, '')}.${ext}`;
        await uploadBytes(ref(fb().storage, path), f, { contentType: f.type });
        uploaded.push({ path, preview: URL.createObjectURL(f) });
      }
      setItems((list) => list.map((it) => (it.key === item.key ? { ...it, images: [...it.images, ...uploaded], uploading: false } : it)));
    } catch (e) {
      update(item.key, { uploading: false });
      setError(errorMessage(e));
    }
  }

  function validate(): boolean {
    const errs: Record<number, string> = {};
    for (const it of items) {
      const r = checkProductUrl(it.url);
      if (!it.url.trim()) errs[it.key] = 'Link produk wajib diisi';
      else if (!r.ok) errs[it.key] = r.reason;
      const q = Number(it.quantity);
      if (!Number.isInteger(q) || q < 1 || q > 99) errs[it.key] = 'Jumlah harus 1 sampai 99';
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!validate()) return setError('Periksa kembali isian yang ditandai merah');
    if (items.some((i) => i.uploading)) return setError('Tunggu upload gambar selesai');
    setBusy(true);
    try {
      const res = await api<{ id: string; orderNo: string }>('/orders', {
        body: {
          customerNotes,
          items: items.map((i) => ({
            url: i.url.trim(),
            name: i.name,
            quantity: Number(i.quantity),
            size: i.size,
            color: i.color,
            variation: i.variation,
            notes: i.notes,
            imagePaths: i.images.map((img) => img.path),
          })),
        },
      });
      track.requestSubmitted(items.length);
      navigate(`/akun/pesanan/${res.id}?baru=1`, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (profile?.status === 'suspended') {
    return <Alert tone="warning">Akun Anda sedang dinonaktifkan. Hubungi kami lewat WhatsApp.</Alert>;
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      <div>
        <h1 className="text-4xl font-bold leading-tight text-ink-900 sm:text-5xl">Request produk baru</h1>
        <p className="mt-2 text-ink-700">Tempel link produk dari toko Jepang. Kami tinjau lalu kirim penawaran. Belum ada pembayaran di tahap ini.</p>
      </div>

      {items.map((it, idx) => (
        <Card key={it.key} className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-ink-900">Produk {idx + 1}</h2>
            {items.length > 1 && (
              <button type="button" className="text-sm font-medium text-red-600" onClick={() => setItems((l) => l.filter((x) => x.key !== it.key))}>
                Hapus
              </button>
            )}
          </div>
          <Field label="Link produk" required error={errors[it.key]}>
            <Input
              type="url"
              inputMode="url"
              placeholder="https://jp.mercari.com/item/..."
              value={it.url}
              onChange={(e) => update(it.key, { url: e.target.value })}
              aria-invalid={!!errors[it.key]}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
            <Field label="Nama produk" hint="Boleh dikosongkan, kami isi dari link.">
              <Input value={it.name} onChange={(e) => update(it.key, { name: e.target.value })} maxLength={200} />
            </Field>
            <Field label="Jumlah" required>
              <Input type="number" inputMode="numeric" min={1} max={99} value={it.quantity} onChange={(e) => update(it.key, { quantity: e.target.value })} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Ukuran">
              <Input value={it.size} onChange={(e) => update(it.key, { size: e.target.value })} maxLength={100} />
            </Field>
            <Field label="Warna">
              <Input value={it.color} onChange={(e) => update(it.key, { color: e.target.value })} maxLength={100} />
            </Field>
            <Field label="Variasi lain">
              <Input value={it.variation} onChange={(e) => update(it.key, { variation: e.target.value })} maxLength={200} />
            </Field>
          </div>
          <Field label="Catatan">
            <TextArea rows={2} value={it.notes} onChange={(e) => update(it.key, { notes: e.target.value })} maxLength={1000} placeholder="Contoh: kondisi bekas tidak apa-apa, maksimal ¥5.000" />
          </Field>
          <div>
            <p className="mb-1.5 text-sm font-medium text-ink-800">Foto produk (opsional, maks. 3)</p>
            <div className="flex flex-wrap items-center gap-3">
              {it.images.map((img) => (
                <div key={img.path} className="relative">
                  <img src={img.preview} alt="" className="h-20 w-20 rounded-lg object-cover ring-1 ring-ink-200" />
                  <button
                    type="button"
                    aria-label="Hapus foto"
                    className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-white text-ink-700 shadow ring-1 ring-ink-200"
                    onClick={() => update(it.key, { images: it.images.filter((x) => x.path !== img.path) })}
                  >
                    ×
                  </button>
                </div>
              ))}
              {it.images.length < 3 && (
                <label className="flex h-20 w-20 cursor-pointer items-center justify-center rounded-lg border-2 border-dashed border-field text-xs text-ink-700 focus-within:border-ink-900 hover:border-ink-900">
                  {it.uploading ? 'Mengunggah…' : '+ Foto'}
                  <input type="file" accept="image/*" multiple className="sr-only" disabled={it.uploading} onChange={(e) => addImages(it, e.target.files)} />
                </label>
              )}
            </div>
          </div>
        </Card>
      ))}

      {items.length < MAX_ITEMS && (
        <Button type="button" variant="secondary" className="w-full" onClick={() => setItems((l) => [...l, blank()])}>
          + Tambah produk lain
        </Button>
      )}

      <Card>
        <Field label="Catatan untuk seluruh pesanan">
          <TextArea value={customerNotes} onChange={(e) => setCustomerNotes(e.target.value)} maxLength={1000} placeholder="Opsional" />
        </Field>
      </Card>

      {error && <Alert tone="error">{error}</Alert>}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Link to="/akun/pesanan" className="self-center px-4 py-3 text-center text-sm font-medium text-ink-700 underline underline-offset-4">
          Batal
        </Link>
        <Button type="submit" size="lg" loading={busy}>
          Kirim request ({items.length} produk)
        </Button>
      </div>
    </form>
  );
}
