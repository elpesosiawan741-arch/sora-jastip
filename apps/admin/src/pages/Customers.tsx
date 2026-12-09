import { useMemo, useState } from 'react';
import { collection, limit, orderBy, query, where } from 'firebase/firestore';
import { Alert, Button, Input, PageLoader, api, errorMessage, fb, useAuth, useCollection } from '@sora/client';
import { formatDateTime, hasPermission, whatsappLink } from '@sora/shared';

interface Customer {
  name: string;
  email: string;
  whatsapp: string;
  status: 'active' | 'suspended';
  orderCount: number;
  createdAt: string;
  address?: { city?: string };
}

export function CustomersPage() {
  const { role } = useAuth();
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { data, loading, error: loadError } = useCollection<Customer>(
    query(collection(fb().db, 'users'), where('role', '==', 'customer'), orderBy('createdAt', 'desc'), limit(500)),
    [],
  );
  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    return s ? data.filter((c) => `${c.name} ${c.email} ${c.whatsapp}`.toLowerCase().includes(s)) : data;
  }, [data, search]);

  async function toggle(c: Customer & { id: string }) {
    const next = c.status === 'active' ? 'suspended' : 'active';
    const reason = next === 'suspended' ? window.prompt('Alasan menonaktifkan pelanggan ini?') : '';
    if (next === 'suspended' && !reason) return;
    setError(null);
    try {
      await api(`/admin/customers/${c.id}/status`, { method: 'PATCH', body: { status: next, reason } });
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold tracking-tight">Pelanggan</h1>
      <Input placeholder="Cari nama, email, atau WhatsApp" value={search} onChange={(e) => setSearch(e.target.value)} />
      {(error || loadError) && <Alert tone="error">{error ?? loadError}</Alert>}
      {loading ? (
        <PageLoader />
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-ink-100">
          <table className="min-w-full text-sm">
            <thead className="bg-ink-50 text-left text-xs uppercase tracking-wide text-ink-500">
              <tr>
                <th className="px-4 py-3">Nama</th>
                <th className="px-4 py-3">Kontak</th>
                <th className="px-4 py-3">Kota</th>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Daftar</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {rows.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-medium">{c.name}</td>
                  <td className="px-4 py-3">
                    <span className="block">{c.email}</span>
                    {c.whatsapp && (
                      <a href={whatsappLink(c.whatsapp, `Halo ${c.name}, ini Sora Jastip.`)} target="_blank" rel="noopener noreferrer" className="text-brand-700">
                        +{c.whatsapp}
                      </a>
                    )}
                  </td>
                  <td className="px-4 py-3">{c.address?.city || '-'}</td>
                  <td className="px-4 py-3">{c.orderCount ?? 0}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-ink-600">{formatDateTime(c.createdAt)}</td>
                  <td className="px-4 py-3">
                    <span className={c.status === 'active' ? 'text-emerald-700' : 'text-red-700'}>{c.status === 'active' ? 'Aktif' : 'Nonaktif'}</span>
                    {hasPermission(role, 'customers.edit') && (
                      <Button size="sm" variant="ghost" className="ml-2" onClick={() => toggle(c)}>
                        {c.status === 'active' ? 'Nonaktifkan' : 'Aktifkan'}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-ink-500">Belum ada pelanggan.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
