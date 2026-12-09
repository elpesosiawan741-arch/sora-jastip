import { useState, type FormEvent } from 'react';
import { Alert, Button, Card, Field, Input, PageLoader, Select, api, errorMessage } from '@sora/client';
import { ROLE_LABELS, STAFF_ROLES, type StaffRole } from '@sora/shared';
import { useApi } from '../useApi';

interface StaffUser {
  id: string;
  email: string;
  name: string;
  role: StaffRole;
}

export function UsersPage() {
  const list = useApi<StaffUser[]>('/admin/users');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<string>('order_admin');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  async function assign(targetEmail: string, targetRole: string) {
    setBusy(true);
    setMsg(null);
    try {
      await api('/admin/users/role', { body: { email: targetEmail, role: targetRole } });
      setMsg({ tone: 'success', text: `${targetEmail}: ${targetRole === 'none' ? 'akses admin dicabut' : ROLE_LABELS[targetRole as StaffRole]}. Pengguna harus login ulang.` });
      await list.reload();
    } catch (e) {
      setMsg({ tone: 'error', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    assign(email.trim(), role);
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Pengguna & peran</h1>
        <p className="mt-1 text-sm text-ink-600">Staf mendaftar dulu lewat website pelanggan, lalu Super Admin memberi peran di sini.</p>
      </div>
      <Card>
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[1fr_200px_auto] sm:items-end">
          <Field label="Email staf"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
          <Field label="Peran">
            <Select value={role} onChange={(e) => setRole(e.target.value)}>
              {STAFF_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
              <option value="none">Cabut akses admin</option>
            </Select>
          </Field>
          <Button type="submit" loading={busy}>Simpan</Button>
        </form>
        {msg && <Alert tone={msg.tone} className="mt-3">{msg.text}</Alert>}
      </Card>
      {list.loading ? (
        <PageLoader />
      ) : list.error ? (
        <Alert tone="error">{list.error}</Alert>
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-ink-100">
          <table className="min-w-full text-sm">
            <thead className="bg-ink-50 text-left text-xs uppercase tracking-wide text-ink-500">
              <tr><th className="px-4 py-3">Email</th><th className="px-4 py-3">Nama</th><th className="px-4 py-3">Peran</th><th className="px-4 py-3" /></tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {list.data?.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3">{u.email}</td>
                  <td className="px-4 py-3">{u.name}</td>
                  <td className="px-4 py-3">{ROLE_LABELS[u.role] ?? u.role}</td>
                  <td className="px-4 py-3 text-right">
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => window.confirm(`Cabut akses admin ${u.email}?`) && assign(u.email, 'none')}>
                      Cabut
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
