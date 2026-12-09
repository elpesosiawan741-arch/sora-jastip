import { useEffect, useState, type FormEvent } from 'react';
import { ref, uploadBytes } from 'firebase/storage';
import { Alert, Button, Card, Field, Input, PageLoader, Select, api, errorMessage, fb, useAuth } from '@sora/client';
import { formatDateTime, formatIdr, hasPermission, type FinanceSettings } from '@sora/shared';
import { MonthPicker, currentMonth, periodQuery } from '../components/PeriodPicker';
import { useApi } from '../useApi';

interface Expense {
  id: string;
  date: string;
  categoryId: string;
  categoryLabel: string;
  amountIdr: number;
  description: string;
  vendor: string;
  receiptPath: string;
  voided: boolean;
  voidReason: string;
}

export function ExpensesPage() {
  const { role } = useAuth();
  const [month, setMonth] = useState(currentMonth());
  const list = useApi<{ expenses: Expense[] }>(`/admin/expenses?${periodQuery(month)}`);
  const settings = useApi<{ value: FinanceSettings; version: number }>('/admin/settings/finance');
  const canWrite = hasPermission(role, 'expenses.write');
  const cats = settings.data?.value.expenseCategories ?? [];
  const total = (list.data?.expenses ?? []).filter((e) => !e.voided).reduce((a, e) => a + e.amountIdr, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Pengeluaran operasional</h1>
        <MonthPicker value={month} onChange={setMonth} />
      </div>
      {canWrite && cats.length > 0 && <ExpenseForm categories={cats} onSaved={list.reload} />}
      <Card>
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">Daftar</h2>
          <p className="text-sm text-ink-600">Total {formatIdr(total)}</p>
        </div>
        {list.loading && !list.data && <PageLoader />}
        {list.error && <Alert tone="error">{list.error}</Alert>}
        {list.data?.expenses.length === 0 && <p className="mt-3 text-sm text-ink-500">Belum ada pengeluaran di periode ini.</p>}
        <ul className="mt-3 divide-y divide-ink-100 text-sm">
          {list.data?.expenses.map((e) => <ExpenseRow key={e.id} e={e} canWrite={canWrite} onChange={list.reload} />)}
        </ul>
      </Card>
      {hasPermission(role, 'settings.edit') && settings.data && <CategoryEditor value={settings.data.value} onSaved={settings.reload} />}
    </div>
  );
}

function ExpenseForm({ categories, onSaved }: { categories: FinanceSettings['expenseCategories']; onSaved: () => Promise<void> }) {
  const active = categories.filter((c) => c.active);
  const [f, setF] = useState({ date: new Date().toISOString().slice(0, 10), categoryId: active[0]?.id ?? '', amountIdr: '', description: '', vendor: '' });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      let receiptPath = '';
      if (file) {
        const ext = file.type === 'application/pdf' ? 'pdf' : (file.name.split('.').pop() ?? 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg';
        receiptPath = `expenses/${f.date.slice(0, 4)}/${crypto.randomUUID().replace(/-/g, '')}.${ext}`;
        await uploadBytes(ref(fb().storage, receiptPath), file, { contentType: file.type });
      }
      await api('/admin/expenses', { body: { ...f, amountIdr: Number(f.amountIdr), date: new Date(`${f.date}T12:00`).toISOString(), receiptPath } });
      setF({ ...f, amountIdr: '', description: '', vendor: '' });
      setFile(null);
      await onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <h2 className="font-semibold">Catat pengeluaran</h2>
      <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-3">
        <Field label="Tanggal"><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required /></Field>
        <Field label="Kategori">
          <Select value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}>
            {active.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </Select>
        </Field>
        <Field label="Jumlah (Rp)"><Input type="number" min={1} value={f.amountIdr} onChange={(e) => setF({ ...f, amountIdr: e.target.value })} required /></Field>
        <Field label="Keterangan" className="sm:col-span-2"><Input value={f.description} maxLength={300} onChange={(e) => setF({ ...f, description: e.target.value })} required /></Field>
        <Field label="Vendor"><Input value={f.vendor} maxLength={100} onChange={(e) => setF({ ...f, vendor: e.target.value })} /></Field>
        <Field label="Bukti/struk" hint="Gambar atau PDF"><Input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
        <div className="flex items-end"><Button type="submit" loading={busy}>Simpan</Button></div>
      </form>
      {error && <Alert tone="error" className="mt-3">{error}</Alert>}
    </Card>
  );
}

function ExpenseRow({ e, canWrite, onChange }: { e: Expense; canWrite: boolean; onChange: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <li className="py-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className={e.voided ? 'text-ink-400 line-through' : ''}>
          <p className="font-medium">{e.description}</p>
          <p className="text-xs text-ink-500">{formatDateTime(e.date)} · {e.categoryLabel}{e.vendor && ` · ${e.vendor}`}{e.receiptPath && ' · ada bukti'}</p>
        </div>
        <div className="text-right">
          <p className={e.voided ? 'text-ink-400 line-through' : ''}>{formatIdr(e.amountIdr)}</p>
          {canWrite && !e.voided && !open && <button type="button" className="text-xs text-red-700" onClick={() => setOpen(true)}>Batalkan</button>}
        </div>
      </div>
      {e.voided && <p className="text-xs text-ink-500">Dibatalkan: {e.voidReason}</p>}
      {open && (
        <form
          className="mt-2 flex flex-col gap-2 sm:flex-row"
          onSubmit={async (ev) => {
            ev.preventDefault();
            setBusy(true);
            setError(null);
            try {
              await api(`/admin/expenses/${e.id}/void`, { body: { reason } });
              await onChange();
            } catch (err) {
              setError(errorMessage(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <Input value={reason} onChange={(ev) => setReason(ev.target.value)} placeholder="Alasan koreksi" minLength={5} required />
          <Button type="submit" size="sm" variant="danger" loading={busy}>Batalkan pengeluaran</Button>
        </form>
      )}
      {error && <Alert tone="error" className="mt-2">{error}</Alert>}
    </li>
  );
}

function CategoryEditor({ value, onSaved }: { value: FinanceSettings; onSaved: () => Promise<void> }) {
  const [cats, setCats] = useState(value.expenseCategories);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  useEffect(() => setCats(value.expenseCategories), [value]);
  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      await api('/admin/settings/finance', { method: 'PUT', body: { value: { ...value, expenseCategories: cats }, reason: 'Ubah kategori pengeluaran' } });
      await onSaved();
      setMsg({ tone: 'success', text: 'Kategori tersimpan' });
    } catch (e) {
      setMsg({ tone: 'error', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <h2 className="font-semibold">Kategori pengeluaran</h2>
      <p className="text-sm text-ink-600">Kategori tidak dihapus agar laporan lama tetap terbaca; nonaktifkan saja.</p>
      <div className="mt-3 space-y-2">
        {cats.map((c, i) => (
          <div key={c.id} className="flex items-center gap-2">
            <Input value={c.label} aria-label="Nama kategori" onChange={(e) => setCats(cats.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            <label className="flex items-center gap-1 text-sm whitespace-nowrap">
              <input type="checkbox" className="h-4 w-4 rounded" checked={c.active} onChange={(e) => setCats(cats.map((x, j) => (j === i ? { ...x, active: e.target.checked } : x)))} /> Aktif
            </label>
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <Button size="sm" variant="secondary" onClick={() => setCats([...cats, { id: `c${Date.now().toString(36)}`, label: '', active: true }])}>+ Tambah kategori</Button>
        <Button size="sm" onClick={save} loading={busy}>Simpan kategori</Button>
      </div>
      {msg && <Alert tone={msg.tone} className="mt-3">{msg.text}</Alert>}
    </Card>
  );
}
