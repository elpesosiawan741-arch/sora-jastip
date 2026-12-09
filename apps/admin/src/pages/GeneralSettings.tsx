import { useEffect, useState } from 'react';
import { Alert, Button, Card, Field, Input, PageLoader, Select, TextArea } from '@sora/client';
import type { PaymentPolicy } from '@sora/shared';
import { SettingsShell } from '../components/SettingsShell';
import { useApi } from '../useApi';

interface PaymentMethod {
  id: string;
  type: 'bank_transfer' | 'qris' | 'ewallet' | 'other';
  label: string;
  accountName: string;
  accountNumber: string;
  instructions: string;
  active: boolean;
}

interface General {
  businessName: string;
  whatsappNumber: string;
  supportEmail: string;
  customerSiteUrl: string;
  paymentPolicy: PaymentPolicy;
  paymentMethods: PaymentMethod[];
}

export function GeneralSettingsPage() {
  const res = useApi<{ value: General; version: number; updatedAt: string | null }>('/admin/settings/general');
  const [v, setV] = useState<General | null>(null);
  useEffect(() => {
    if (res.data) setV(structuredClone(res.data.value));
  }, [res.data]);

  if (res.loading && !v) return <PageLoader />;
  if (res.error) return <Alert tone="error">{res.error}</Alert>;
  if (!v) return null;
  const set = <K extends keyof General>(k: K, val: General[K]) => setV({ ...v, [k]: val });

  return (
    <SettingsShell
      title="Setting umum"
      description="Kontak bisnis, kebijakan pembayaran, dan metode pembayaran. Kontak dan metode aktif tampil di website pelanggan."
      kind="general"
      version={res.data?.version}
      updatedAt={res.data?.updatedAt}
      canEdit
      value={v}
      onSaved={res.reload}
    >
      <Card className="grid gap-4 sm:grid-cols-2">
        <Field label="Nama bisnis"><Input value={v.businessName} onChange={(e) => set('businessName', e.target.value)} /></Field>
        <Field label="Nomor WhatsApp bisnis" hint="Format 62812xxxx atau 0812xxxx"><Input value={v.whatsappNumber} onChange={(e) => set('whatsappNumber', e.target.value)} /></Field>
        <Field label="Email dukungan"><Input type="email" value={v.supportEmail} onChange={(e) => set('supportEmail', e.target.value)} /></Field>
        <Field label="URL website pelanggan" hint="Contoh https://sorajastip.com. Dipakai di link pesan WhatsApp.">
          <Input type="url" value={v.customerSiteUrl ?? ''} onChange={(e) => set('customerSiteUrl', e.target.value)} placeholder="https://" />
        </Field>
        <Field label="Kebijakan pembayaran" hint="Keputusan no. 1: lunas di depan.">
          <Select value={v.paymentPolicy} onChange={(e) => set('paymentPolicy', e.target.value as PaymentPolicy)}>
            <option value="full_upfront">Lunas di depan (produk + estimasi kargo)</option>
            <option value="two_stage">Dua tahap (produk dulu, kargo setelah ditimbang)</option>
          </Select>
        </Field>
      </Card>
      <Card className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Metode pembayaran</h2>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() =>
              set('paymentMethods', [
                ...v.paymentMethods,
                { id: `pm${Date.now().toString(36)}`, type: 'bank_transfer', label: '', accountName: '', accountNumber: '', instructions: '', active: true },
              ])
            }
          >
            + Tambah metode
          </Button>
        </div>
        {v.paymentMethods.length === 0 && <p className="text-sm text-ink-500">Belum ada metode pembayaran.</p>}
        {v.paymentMethods.map((m, i) => {
          const upd = (patch: Partial<PaymentMethod>) => set('paymentMethods', v.paymentMethods.map((x, j) => (j === i ? { ...x, ...patch } : x)));
          return (
            <div key={m.id} className="grid gap-3 rounded-xl bg-ink-50 p-4 sm:grid-cols-2">
              <Field label="Jenis">
                <Select value={m.type} onChange={(e) => upd({ type: e.target.value as PaymentMethod['type'] })}>
                  <option value="bank_transfer">Transfer bank</option>
                  <option value="qris">QRIS</option>
                  <option value="ewallet">E-wallet</option>
                  <option value="other">Lainnya</option>
                </Select>
              </Field>
              <Field label="Nama tampilan"><Input value={m.label} onChange={(e) => upd({ label: e.target.value })} placeholder="BCA" /></Field>
              <Field label="Atas nama"><Input value={m.accountName} onChange={(e) => upd({ accountName: e.target.value })} /></Field>
              <Field label="Nomor rekening/akun"><Input value={m.accountNumber} onChange={(e) => upd({ accountNumber: e.target.value })} /></Field>
              <Field label="Instruksi" className="sm:col-span-2"><TextArea rows={2} value={m.instructions} onChange={(e) => upd({ instructions: e.target.value })} /></Field>
              <div className="flex items-center justify-between sm:col-span-2">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="h-4 w-4 rounded" checked={m.active} onChange={(e) => upd({ active: e.target.checked })} /> Aktif
                </label>
                <Button type="button" size="sm" variant="ghost" onClick={() => set('paymentMethods', v.paymentMethods.filter((_, j) => j !== i))}>
                  Hapus
                </Button>
              </div>
            </div>
          );
        })}
      </Card>
    </SettingsShell>
  );
}
