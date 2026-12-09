import { useEffect, useState } from 'react';
import { Alert, Card, Field, PageLoader, Select, useAuth } from '@sora/client';
import { formatIdr, hasPermission, type CargoSettings } from '@sora/shared';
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
        <p className="text-sm text-ink-600">Berat tertagih = maks(berat aktual, P × L × T ÷ pembagi), lalu dibulatkan, minimal sesuai berat minimum.</p>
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
          <Field label="Langkah pembulatan (kg)" hint="1 = kg bulat berikutnya, 0,5 = setengah kg">
            <NumberInput step="0.1" value={v.roundingStepKg} onChange={(n) => set('roundingStepKg', n)} />
          </Field>
          <Field label="Berat tertagih minimum (kg)" hint="Keputusan bisnis no. 6">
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
    </SettingsShell>
  );
}
