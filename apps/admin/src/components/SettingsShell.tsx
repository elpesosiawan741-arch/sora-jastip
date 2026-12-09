import { useState, type FormEvent, type ReactNode } from 'react';
import { Alert, Button, Card, Field, Input, api, errorMessage } from '@sora/client';
import { formatDateTime } from '@sora/shared';

interface Props {
  title: string;
  description: ReactNode;
  kind: 'pricing' | 'cargo' | 'general' | 'legal';
  version?: number;
  updatedAt?: string | null;
  canEdit: boolean;
  value: unknown;
  onSaved: () => void;
  children: ReactNode;
}

/** Common frame for settings forms: version info, change reason, save, error display. */
export function SettingsShell({ title, description, kind, version, updatedAt, canEdit, value, onSaved, children }: Props) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!canEdit) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await api(`/admin/settings/${kind}`, { method: 'PUT', body: { value, reason } });
      setReason('');
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-ink-600">{description}</p>
        {version != null && (
          <p className="mt-1 text-xs text-ink-500">
            Versi aktif: {version}
            {updatedAt && ` · diubah ${formatDateTime(updatedAt)}`}
          </p>
        )}
      </div>
      {!canEdit && <Alert>Hanya Super Admin yang bisa mengubah setting ini. Anda melihat dalam mode baca.</Alert>}
      <fieldset disabled={!canEdit} className="space-y-5">
        {children}
      </fieldset>
      {canEdit && (
        <Card className="space-y-4">
          <Field label="Alasan perubahan" hint="Disimpan di riwayat versi dan audit log.">
            <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="Contoh: kurs JPY turun" />
          </Field>
          {error && <Alert tone="error">{error}</Alert>}
          {saved && <Alert tone="success">Tersimpan sebagai versi baru.{kind === 'pricing' || kind === 'cargo' ? ' Penawaran yang sudah terkirim tidak berubah.' : ''}</Alert>}
          <Button type="submit" loading={busy}>
            Simpan sebagai versi baru
          </Button>
        </Card>
      )}
    </form>
  );
}

export function NumberInput({ value, onChange, ...rest }: { value: number; onChange: (n: number) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return <Input type="number" inputMode="decimal" value={Number.isFinite(value) ? value : ''} onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))} {...rest} />;
}
