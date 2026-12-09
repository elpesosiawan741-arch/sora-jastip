import { Alert, PageLoader } from '@sora/client';
import { formatDateTime } from '@sora/shared';
import { useApi } from '../useApi';

interface Entry {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  actorEmail: string;
  actorRole: string;
  before: unknown;
  after: unknown;
  meta: Record<string, unknown> | null;
  createdAt: string;
}

export function AuditPage() {
  const { data, loading, error } = useApi<Entry[]>('/admin/audit?limit=200');
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Audit log</h1>
        <p className="mt-1 text-sm text-ink-600">200 aksi sensitif terakhir. Entri tidak bisa diubah atau dihapus.</p>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {loading ? (
        <PageLoader />
      ) : (
        <ul className="space-y-2">
          {data?.map((e) => (
            <li key={e.id} className="rounded-xl bg-white p-4 text-sm ring-1 ring-ink-100">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-mono font-medium">{e.action}</span>
                <span className="text-ink-500">{formatDateTime(e.createdAt)}</span>
              </div>
              <p className="mt-1 text-ink-600">
                {e.actorEmail} ({e.actorRole}) · {e.targetType} {e.targetId}
              </p>
              <details className="mt-2">
                <summary className="cursor-pointer text-xs text-brand-700">Detail perubahan</summary>
                <pre className="mt-2 overflow-x-auto rounded-lg bg-ink-50 p-3 text-xs">{JSON.stringify({ before: e.before, after: e.after, meta: e.meta }, null, 2)}</pre>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
