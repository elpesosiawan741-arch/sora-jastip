import { useState, type FormEvent } from 'react';
import { Alert, Button, Card, Field, Input, Select, api, errorMessage } from '@sora/client';
import { formatIdr, type PricingSettings } from '@sora/shared';
import { useApi } from '../useApi';

interface Result {
  pricingVersion: number;
  cargoVersion: number;
  product: { rate: number; unitPriceIdr: number; productIdr: number; markupPercent: number; markupIdr: number; minMarkupApplied: boolean; source: string; totalIdr: number };
  cargo: null | { actualKg: number; volumetricKg: number; chargeableKg: number; customerChargeIdr: number; internalCostIdr?: number; marginIdr?: number };
  estimatedTotalIdr: number;
}

export function CalculatorPage() {
  const pricing = useApi<{ value: PricingSettings }>('/admin/settings/pricing');
  const [f, setF] = useState({ priceJpy: '', quantity: '1', category: '', weightKg: '', lengthCm: '', widthCm: '', heightCm: '' });
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = { priceJpy: Number(f.priceJpy), quantity: Number(f.quantity), category: f.category };
      for (const k of ['weightKg', 'lengthCm', 'widthCm', 'heightCm'] as const) if (f[k] !== '') body[k] = Number(f[k]);
      setResult(await api<Result>('/admin/pricing/preview', { body }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Kalkulator harga</h1>
        <p className="mt-1 text-sm text-ink-600">Menghitung dengan setting harga dan kargo yang sedang aktif. Tidak menyimpan apa pun.</p>
      </div>
      <form onSubmit={submit}>
        <Card className="grid gap-4 sm:grid-cols-3">
          <Field label="Harga satuan (JPY)" required><Input type="number" min={0} value={f.priceJpy} onChange={set('priceJpy')} required /></Field>
          <Field label="Jumlah"><Input type="number" min={1} max={99} value={f.quantity} onChange={set('quantity')} /></Field>
          <Field label="Kategori">
            <Select value={f.category} onChange={set('category')}>
              <option value="">Umum (tier)</option>
              {pricing.data?.value.categoryRules.map((c) => <option key={c.id} value={c.category}>{c.label}</option>)}
            </Select>
          </Field>
          <Field label="Berat aktual (kg)" hint="Opsional, untuk estimasi kargo"><Input type="number" step="0.01" min={0} value={f.weightKg} onChange={set('weightKg')} /></Field>
          <div className="grid grid-cols-3 gap-2 sm:col-span-2">
            <Field label="P (cm)"><Input type="number" min={0} value={f.lengthCm} onChange={set('lengthCm')} /></Field>
            <Field label="L (cm)"><Input type="number" min={0} value={f.widthCm} onChange={set('widthCm')} /></Field>
            <Field label="T (cm)"><Input type="number" min={0} value={f.heightCm} onChange={set('heightCm')} /></Field>
          </div>
          <div className="sm:col-span-3">
            <Button type="submit" loading={busy}>Hitung</Button>
          </div>
        </Card>
      </form>
      {error && <Alert tone="error">{error}</Alert>}
      {result && (
        <Card>
          <dl className="divide-y divide-ink-100 text-sm">
            <Row label={`Harga produk (kurs ${result.product.rate})`} value={formatIdr(result.product.productIdr)} />
            <Row
              label={`Markup ${result.product.source === 'category' ? 'kategori' : 'tier'} ${result.product.markupPercent}%${result.product.minMarkupApplied ? ' (minimum berlaku)' : ''}`}
              value={formatIdr(result.product.markupIdr)}
            />
            <Row label="Subtotal produk" value={formatIdr(result.product.totalIdr)} strong />
            {result.cargo && (
              <>
                <Row label={`Berat tertagih (aktual ${result.cargo.actualKg} kg, volume ${result.cargo.volumetricKg} kg)`} value={`${result.cargo.chargeableKg} kg`} />
                <Row label="Ongkos kargo pelanggan" value={formatIdr(result.cargo.customerChargeIdr)} />
                {result.cargo.internalCostIdr != null && (
                  <>
                    <Row label="Biaya kargo internal (rahasia)" value={formatIdr(result.cargo.internalCostIdr)} muted />
                    <Row label="Margin kargo" value={formatIdr(result.cargo.marginIdr ?? 0)} muted />
                  </>
                )}
              </>
            )}
            <Row label="Estimasi total ke pelanggan" value={formatIdr(result.estimatedTotalIdr)} strong />
          </dl>
          <p className="mt-3 text-xs text-ink-500">Setting harga v{result.pricingVersion}, setting kargo v{result.cargoVersion}.</p>
        </Card>
      )}
    </div>
  );
}

function Row({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 py-2.5 ${muted ? 'text-ink-500' : ''}`}>
      <dt>{label}</dt>
      <dd className={strong ? 'font-bold text-ink-900' : 'font-medium'}>{value}</dd>
    </div>
  );
}
