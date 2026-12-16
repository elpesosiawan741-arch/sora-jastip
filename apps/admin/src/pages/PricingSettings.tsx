import { useEffect, useState } from 'react';
import { Alert, Button, Card, Field, Input, PageLoader, Select, api, errorMessage, useAuth } from '@sora/client';
import { formatDateTime, formatIdr, hasPermission, isAutoRate, quotationRate, type PricingSettings } from '@sora/shared';
import { NumberInput, SettingsShell } from '../components/SettingsShell';
import { useApi } from '../useApi';

export function PricingSettingsPage() {
  const { role } = useAuth();
  const res = useApi<{ value: PricingSettings; version: number; updatedAt: string | null }>('/admin/settings/pricing');
  const fx = useApi<FxStatus>('/admin/settings/pricing/fx');
  const [v, setV] = useState<PricingSettings | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  useEffect(() => {
    if (res.data) setV(structuredClone(res.data.value));
  }, [res.data]);

  if (res.loading && !v) return <PageLoader />;
  if (res.error) return <Alert tone="error">{res.error}</Alert>;
  if (!v) return null;

  const set = <K extends keyof PricingSettings>(k: K, val: PricingSettings[K]) => setV({ ...v, [k]: val });
  const sortedTiers = v.tiers.map((t, i) => ({ ...t, i }));
  const auto = isAutoRate(v);
  const savedAuto = res.data ? isAutoRate(res.data.value) : false;
  const canEdit = hasPermission(role, 'pricing.edit');

  async function refreshNow() {
    setRefreshing(true);
    setRefreshMsg(null);
    try {
      const r = await api<{ result: { status: string; reason?: string } }>('/admin/settings/pricing/fx/refresh', { method: 'POST' });
      const s = r.result.status;
      setRefreshMsg(
        s === 'updated'
          ? { tone: 'success', text: 'Kurs acuan diperbarui sebagai versi baru.' }
          : s === 'unchanged'
            ? { tone: 'success', text: 'Kurs pasar sama dengan kurs acuan sekarang, tidak ada perubahan.' }
            : { tone: 'error', text: r.result.reason ?? 'Gagal mengambil kurs.' },
      );
      res.reload();
      fx.reload();
    } catch (e) {
      setRefreshMsg({ tone: 'error', text: errorMessage(e) });
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <SettingsShell
      title="Setting harga produk"
      description="Semua angka di sini dipakai mesin harga. Perubahan hanya berlaku untuk penawaran baru."
      kind="pricing"
      version={res.data?.version}
      updatedAt={res.data?.updatedAt}
      canEdit={canEdit}
      value={v}
      onSaved={res.reload}
    >
      <Card className="space-y-4">
        <h2 className="font-semibold">Kurs</h2>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Sumber kurs acuan" hint={auto ? 'Diambil otomatis setiap hari' : 'Diisi manual oleh admin'}>
            <Select value={auto ? 'auto' : 'manual'} onChange={(e) => set('rateMode', e.target.value as 'auto' | 'manual')}>
              <option value="auto">Otomatis (harian)</option>
              <option value="manual">Manual</option>
            </Select>
          </Field>
          <Field label="Kurs acuan (Rp per ¥1)" hint={auto ? 'Terkunci di mode otomatis' : undefined}>
            <NumberInput step="0.01" value={v.referenceRate} disabled={auto} onChange={(n) => set('referenceRate', n)} />
          </Field>
          <Field label="Buffer kurs (Rp)">
            <NumberInput step="0.01" value={v.rateBuffer} onChange={(n) => set('rateBuffer', n)} />
          </Field>
          <Field label="Masa berlaku penawaran (jam)">
            <NumberInput value={v.quotationValidityHours} onChange={(n) => set('quotationValidityHours', n)} />
          </Field>
        </div>
        <p className="text-sm text-ink-700">
          Kurs penawaran: <strong>Rp{quotationRate(v).toLocaleString('id-ID')}</strong> per ¥1 (kurs acuan + buffer)
        </p>
        {auto && (
          <div className="space-y-2 rounded-xl bg-ink-50 p-3 text-sm text-ink-700">
            <p>
              Kurs acuan diambil setiap hari sekitar pukul 07.00 WIB dari Frankfurter (data European Central Bank), cadangan open.er-api.com. Ini kurs tengah
              referensi, bukan kurs jual bank, jadi buffer menutup selisihnya. Jika pengambilan gagal, kurs terakhir tetap dipakai.
            </p>
            {fx.data && (
              <p>
                {fx.data.lastSuccessAt ? (
                  <>
                    Terakhir diperbarui: <strong>{formatDateTime(fx.data.lastSuccessAt)}</strong>
                    {fx.data.marketRate != null && ` · kurs pasar ¥1 = Rp${fx.data.marketRate.toLocaleString('id-ID')}`}
                    {fx.data.source && ` · ${fx.data.source === 'frankfurter' ? 'Frankfurter (ECB)' : 'open.er-api.com'}`}
                    {fx.data.rateDate && `, kurs tanggal ${fx.data.rateDate}`}
                  </>
                ) : (
                  'Belum pernah diperbarui otomatis.'
                )}
              </p>
            )}
            {fx.data?.lastError && <Alert tone="error">Percobaan terakhir gagal: {fx.data.lastError}</Alert>}
            {refreshMsg && <Alert tone={refreshMsg.tone}>{refreshMsg.text}</Alert>}
            {canEdit && savedAuto && (
              <Button type="button" size="sm" variant="secondary" loading={refreshing} onClick={refreshNow}>
                Perbarui sekarang
              </Button>
            )}
            {canEdit && !savedAuto && <p className="text-ink-500">Simpan dulu agar mode otomatis aktif; kurs hari ini langsung diambil setelah disimpan.</p>}
          </div>
        )}
      </Card>

      <Card className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Tier markup</h2>
          <Button type="button" size="sm" variant="secondary" onClick={() => set('tiers', [...v.tiers, { minIdr: 0, markupPercent: 0 }])}>
            + Tambah tier
          </Button>
        </div>
        <p className="text-sm text-ink-600">Tier berlaku jika harga produk (Rp) ≥ batas bawah. Tier dengan batas bawah tertinggi yang terpenuhi dipakai. Harus ada tier dari Rp0.</p>
        <div className="space-y-2">
          {sortedTiers.map((t) => (
            <div key={t.i} className="grid grid-cols-[1fr_120px_auto] items-end gap-2">
              <Field label="Mulai dari (Rp)">
                <NumberInput value={t.minIdr} onChange={(n) => set('tiers', v.tiers.map((x, j) => (j === t.i ? { ...x, minIdr: n } : x)))} />
              </Field>
              <Field label="Markup %">
                <NumberInput step="0.1" value={t.markupPercent} onChange={(n) => set('tiers', v.tiers.map((x, j) => (j === t.i ? { ...x, markupPercent: n } : x)))} />
              </Field>
              <Button type="button" variant="ghost" size="sm" aria-label="Hapus tier" disabled={v.tiers.length <= 1} onClick={() => set('tiers', v.tiers.filter((_, j) => j !== t.i))}>
                Hapus
              </Button>
            </div>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Markup minimum (Rp)" hint={formatIdr(v.minMarkupIdr || 0)}>
            <NumberInput value={v.minMarkupIdr} onChange={(n) => set('minMarkupIdr', n)} />
          </Field>
          <Field label="Dasar perhitungan tier" hint="Keputusan bisnis no. 2">
            <Select value={v.tierBasis} onChange={(e) => set('tierBasis', e.target.value as PricingSettings['tierBasis'])}>
              <option value="line">Per baris (harga × jumlah)</option>
              <option value="unit">Per unit</option>
            </Select>
          </Field>
          <Field label="Pembulatan total ke atas (Rp)" hint="1 = tanpa pembulatan">
            <NumberInput value={v.roundingIdr} onChange={(n) => set('roundingIdr', n)} />
          </Field>
        </div>
      </Card>

      <Card className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Markup per kategori</h2>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() =>
              set('categoryRules', [...v.categoryRules, { id: `r${Date.now().toString(36)}`, category: '', label: '', markupPercent: 0, minMarkupIdr: null }])
            }
          >
            + Tambah kategori
          </Button>
        </div>
        <p className="text-sm text-ink-600">Jika produk diberi kategori, aturan kategori menggantikan tier umum.</p>
        {v.categoryRules.length === 0 && <p className="text-sm text-ink-500">Belum ada aturan kategori.</p>}
        {v.categoryRules.map((r, i) => {
          const upd = (patch: Partial<typeof r>) => set('categoryRules', v.categoryRules.map((x, j) => (j === i ? { ...x, ...patch } : x)));
          return (
            <div key={r.id} className="grid gap-2 rounded-xl bg-ink-50 p-3 sm:grid-cols-[1fr_1fr_100px_140px_auto] sm:items-end">
              <Field label="Kode"><Input value={r.category} onChange={(e) => upd({ category: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') })} placeholder="elektronik" /></Field>
              <Field label="Nama"><Input value={r.label} onChange={(e) => upd({ label: e.target.value })} placeholder="Elektronik" /></Field>
              <Field label="Markup %"><NumberInput step="0.1" value={r.markupPercent} onChange={(n) => upd({ markupPercent: n })} /></Field>
              <Field label="Min. markup (Rp)" hint="Kosong = umum">
                <Input type="number" value={r.minMarkupIdr ?? ''} onChange={(e) => upd({ minMarkupIdr: e.target.value === '' ? null : Number(e.target.value) })} />
              </Field>
              <Button type="button" variant="ghost" size="sm" onClick={() => set('categoryRules', v.categoryRules.filter((_, j) => j !== i))}>
                Hapus
              </Button>
            </div>
          );
        })}
      </Card>
    </SettingsShell>
  );
}

interface FxStatus {
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  source: 'frankfurter' | 'open.er-api' | null;
  marketRate: number | null;
  rateDate: string | null;
  lastError: string | null;
}
