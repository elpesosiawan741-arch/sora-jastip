import { useState, type FormEvent } from 'react';
import { Alert, Button, Field, Input, api, errorMessage, type Profile } from '@sora/client';
import { normalizeWhatsapp } from '@sora/shared';

interface Props {
  initial?: Profile | null;
  submitLabel: string;
  showAddress?: boolean;
  onSaved?: () => void;
}

const emptyAddress = { recipientName: '', line1: '', district: '', city: '', province: '', postalCode: '' };

export function ProfileForm({ initial, submitLabel, showAddress = true, onSaved }: Props) {
  const [name, setName] = useState(initial?.name ?? '');
  const [whatsapp, setWhatsapp] = useState(initial?.whatsapp ? `+${initial.whatsapp}` : '');
  const [address, setAddress] = useState({ ...emptyAddress, ...(initial?.address ?? {}) });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    if (name.trim().length < 2) return setError('Nama minimal 2 huruf');
    if (!normalizeWhatsapp(whatsapp)) return setError('Nomor WhatsApp tidak valid (contoh: 0812xxxxxxx)');
    setBusy(true);
    try {
      await api('/me/profile', { method: 'PUT', body: { name, whatsapp, ...(showAddress ? { address } : {}) } });
      setSaved(true);
      onSaved?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const addr = (k: keyof typeof emptyAddress) => ({
    value: address[k] ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setAddress((a) => ({ ...a, [k]: e.target.value })),
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {error && <Alert tone="error">{error}</Alert>}
      {saved && <Alert tone="success">Profil tersimpan.</Alert>}
      <Field label="Nama lengkap" required>
        <Input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
      </Field>
      <Field label="Nomor WhatsApp" required>
        <Input type="tel" inputMode="tel" autoComplete="tel" placeholder="0812xxxxxxxx" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} />
      </Field>
      {showAddress && (
        <fieldset className="space-y-4 border-t border-washi-200 pt-6">
          <legend className="float-left mb-4 w-full font-serif text-xl font-bold text-ink-900">Alamat pengiriman di Indonesia</legend>
          <Field label="Nama penerima" className="clear-both">
            <Input autoComplete="shipping name" {...addr('recipientName')} maxLength={100} />
          </Field>
          <Field label="Alamat lengkap" hint="Nama jalan, nomor rumah, RT/RW, patokan.">
            <Input autoComplete="shipping street-address" {...addr('line1')} maxLength={300} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Kecamatan">
              <Input {...addr('district')} maxLength={100} />
            </Field>
            <Field label="Kota/Kabupaten">
              <Input autoComplete="shipping address-level2" {...addr('city')} maxLength={100} />
            </Field>
            <Field label="Provinsi">
              <Input autoComplete="shipping address-level1" {...addr('province')} maxLength={100} />
            </Field>
            <Field label="Kode pos">
              <Input inputMode="numeric" autoComplete="shipping postal-code" {...addr('postalCode')} maxLength={10} />
            </Field>
          </div>
        </fieldset>
      )}
      <Button type="submit" size="lg" className="w-full sm:w-auto" loading={busy}>
        {submitLabel}
      </Button>
    </form>
  );
}
