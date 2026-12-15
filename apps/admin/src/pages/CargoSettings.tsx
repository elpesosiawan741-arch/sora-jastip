import { useEffect, useState } from 'react';
import { Alert, Card, Field, Input, PageLoader, Select, useAuth } from '@sora/client';
import { cargoOptions, formatIdr, hasPermission, hematRules, type CargoSettings } from '@sora/shared';
import { NumberInput, SettingsShell } from '../components/SettingsShell';
import { useApi } from '../useApi';

export function CargoSettingsPage() {
  const { role } = useAuth();
  const res = useApi<{ value: CargoSettings; version: number; updatedAt: string | null }>('/admin/settings/cargo');
  const [v, setV] = useState<CargoSettings | null>(null);
  useEffect(() => {
    if (res.data) setV(structuredClone(res.data.value));
  }, [res.data]);

  if (res.loading && !v) return <PageLoader />;
  if (res.error) return <Alert tone="error">{res.error}</Alert>;
  if (!v) return null;
  const set = <K extends keyof CargoSettings>(k: K, val: CargoSettings[K]) => setV({ ...v, [k]: val });
  const seesInternal = v.internalCostPerKg !== undefined;
  const h = hematRules(v);
  // Example for the hint: a bag of 0.6 kg in a 35 × 25 × 15 cm store box.
  const example = v.volumetricDivisor > 0 ? cargoOptions(0.6, { lengthCm: 35, widthCm: 25, heightCm: 15 }, { ...v, hematEnabled: true }) : null;

  return (
    <SettingsShell
      title="Setting kargo"
      description="Tarif kargo dan aturan berat. Biaya internal tidak pernah ditampilkan ke pelanggan."
      kind="cargo"
      version={res.data?.version}
      updatedAt={res.data?.updatedAt}
      canEdit={hasPermission(role, 'settings.edit')}
      value={v}
      onSaved={res.reload}
    >
      <Card className="space-y-4">
        <h2 className="font-semibold">Tarif per kg</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tarif ke pelanggan (Rp/kg)" hint={formatIdr(v.customerTariffPerKg || 0)}>
            <NumberInput value={v.customerTariffPerKg} onChange={(n) => set('customerTariffPerKg', n)} />
          </Field>
          {seesInternal && (
            <Field label="Biaya internal (Rp/kg)" hint={`Margin nominal: ${formatIdr((v.customerTariffPerKg || 0) - (v.internalCostPerKg || 0))}/kg`}>
              <NumberInput value={v.internalCostPerKg} onChange={(n) => set('internalCostPerKg', n)} />
            </Field>
          )}
        </div>
      </Card>
      <Card className="space-y-4">
        <h2 className="font-semibold">Berat tertagih</h2>
        <p className="text-sm text-ink-600">
          Pengiriman <strong>Langsung</strong> (tanpa repack): berat tertagih = maks(berat aktual, P × L × T ÷ pembagi), lalu dibulatkan, minimal sesuai berat minimum.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Pembagi volumetrik">
            <NumberInput value={v.volumetricDivisor} onChange={(n) => set('volumetricDivisor', n)} />
          </Field>
          <Field label="Pembulatan">
            <Select value={v.weightRounding} onChange={(e) => set('weightRounding', e.target.value as CargoSettings['weightRounding'])}>
              <option value="ceil">Bulatkan ke atas</option>
              <option value="none">Tanpa pembulatan</option>
            </Select>
          </Field>
          <Field label="Langkah pembulatan Langsung (kg)" hint="1 = kg bulat berikutnya, 0,5 = setengah kg">
            <NumberInput step="0.1" value={v.roundingStepKg} onChange={(n) => set('roundingStepKg', n)} />
          </Field>
          <Field label="Berat tertagih minimum Langsung (kg)" hint="Keputusan bisnis no. 6">
            <NumberInput step="0.1" value={v.minChargeableKg} onChange={(n) => set('minChargeableKg', n)} />
          </Field>
          <Field label="Toleransi selisih biaya kargo (%)" hint="Selisih ongkir kargo (naik atau turun) sampai batas ini tidak mengubah tagihan. Di atasnya, kenaikan ditagih penuh setelah pelanggan setuju.">
            <NumberInput step="0.1" value={v.varianceTolerancePercent} onChange={(n) => set('varianceTolerancePercent', n)} />
          </Field>
          <Field label="Jika berat aktual lebih ringan" hint="Di luar toleransi">
            <Select value={v.underchargePolicy ?? 'keep_quote'} onChange={(e) => set('underchargePolicy', e.target.value as CargoSettings['underchargePolicy'])}>
              <option value="keep_quote">Tetap sesuai penawaran (keputusan no. 1)</option>
              <option value="credit_difference">Selisih jadi saldo pengembalian pelanggan</option>
            </Select>
          </Field>
        </div>
      </Card>
      <Card className="space-y-4">
        <h2 className="font-semibold">Pengiriman Hemat (repack)</h2>
        <p className="text-sm text-ink-600">
          Barang dikeluarkan dari kardus toko dan dikemas ulang dengan rapat, lalu ikut batch. Berat tertagih = berat asli paket setelah repack (termasuk bahan
          packing), tanpa berat volume. Tarif per kg sama dengan Langsung; langkah pembulatan dan minimum diatur sendiri.
        </p>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" className="h-4 w-4 rounded" checked={h.hematEnabled} onChange={(e) => set('hematEnabled', e.target.checked)} />
          Tawarkan pengiriman Hemat ke pelanggan
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Berat tertagih minimum Hemat (kg)">
            <NumberInput step="0.1" value={h.hematMinChargeableKg} onChange={(n) => set('hematMinChargeableKg', n)} />
          </Field>
          <Field label="Langkah pembulatan Hemat (kg)" hint="0,1 = dibulatkan ke atas per 0,1 kg">
            <NumberInput step="0.1" value={h.hematRoundingStepKg} onChange={(n) => set('hematRoundingStepKg', n)} />
          </Field>
          <Field label="Biaya repack per pesanan (Rp)" hint={h.repackFeeIdr ? formatIdr(h.repackFeeIdr) : 'Rp0 = tidak ditagih terpisah'}>
            <NumberInput value={h.repackFeeIdr} onChange={(n) => set('repackFeeIdr', n)} />
          </Field>
          <Field label="Cadangan bahan packing di penawaran (%)" hint="Ditambahkan ke estimasi berat Hemat, supaya pelanggan tidak kena tagihan tambahan karena kardus dan bubble wrap.">
            <NumberInput step="1" value={h.hematPackingAllowancePercent} onChange={(n) => set('hematPackingAllowancePercent', n)} />
          </Field>
          <Field label="Cadangan bahan packing minimum (kg)">
            <NumberInput step="0.05" value={h.hematPackingAllowanceMinKg} onChange={(n) => set('hematPackingAllowanceMinKg', n)} />
          </Field>
          <Field label="Estimasi tiba Hemat" hint="Tampil ke pelanggan">
            <Input value={h.hematEtaText} maxLength={40} onChange={(e) => set('hematEtaText', e.target.value)} />
          </Field>
          <Field label="Estimasi tiba Langsung" hint="Tampil ke pelanggan">
            <Input value={h.langsungEtaText} maxLength={40} onChange={(e) => set('langsungEtaText', e.target.value)} />
          </Field>
        </div>
        {example?.hemat && (
          <p className="rounded-lg bg-ink-50 px-3 py-2 text-sm text-ink-700">
            Contoh tas 0,6 kg dalam kardus 35 × 25 × 15 cm: Langsung ditagih {example.langsung.chargeableKg.toLocaleString('id-ID')} kg ={' '}
            {formatIdr(example.langsung.totalIdr)}; Hemat ditagih {example.hemat.chargeableKg.toLocaleString('id-ID')} kg (termasuk cadangan packing) ={' '}
            {formatIdr(example.hemat.totalIdr)}.
          </p>
        )}
      </Card>
    </SettingsShell>
  );
}
