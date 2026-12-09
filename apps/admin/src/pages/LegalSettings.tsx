import { useEffect, useState } from 'react';
import { Alert, Card, Field, Input, LegalText, PageLoader, TextArea, cx } from '@sora/client';
import { LEGAL_LABELS, LEGAL_PAGES, LEGAL_SLUGS, fillLegalPlaceholders, type LegalPage, type LegalSettings } from '@sora/shared';
import { SettingsShell } from '../components/SettingsShell';
import { useApi } from '../useApi';

interface General {
  businessName: string;
  whatsappNumber: string;
  supportEmail: string;
  customerSiteUrl?: string;
}

export function LegalSettingsPage() {
  const res = useApi<{ value: LegalSettings; version: number; updatedAt: string | null }>('/admin/settings/legal');
  const general = useApi<{ value: General }>('/admin/settings/general');
  const [v, setV] = useState<LegalSettings | null>(null);
  const [tab, setTab] = useState<LegalPage>('terms');
  useEffect(() => {
    if (res.data) setV(structuredClone(res.data.value));
  }, [res.data]);

  if (res.loading && !v) return <PageLoader />;
  if (res.error) return <Alert tone="error">{res.error}</Alert>;
  if (!v) return null;
  const page = v.pages[tab];
  const setPage = (patch: Partial<typeof page>) => setV({ ...v, pages: { ...v.pages, [tab]: { ...page, ...patch } } });
  const g = general.data?.value;
  const preview = fillLegalPlaceholders(page.body, { businessName: g?.businessName ?? '', whatsapp: g?.whatsappNumber ?? '', email: g?.supportEmail ?? '', website: g?.customerSiteUrl ?? '' });
  const todos = LEGAL_PAGES.filter((p) => v.pages[p].body.includes('[['));

  return (
    <SettingsShell
      title="Halaman kebijakan"
      description="Syarat layanan, kebijakan privasi, refund & pembatalan, dan barang terlarang yang tampil di website pelanggan."
      kind="legal"
      version={res.data?.version}
      updatedAt={res.data?.updatedAt}
      canEdit
      value={v}
      onSaved={res.reload}
    >
      {todos.length > 0 && (
        <Alert>
          Masih ada bagian bertanda kuning yang perlu diisi sebelum launch: {todos.map((p) => LEGAL_LABELS[p]).join(', ')}. Bagian itu ditulis di antara <code>[[ ]]</code>.
        </Alert>
      )}
      <div className="flex flex-wrap gap-2" role="tablist">
        {LEGAL_PAGES.map((p) => (
          <button
            key={p}
            type="button"
            role="tab"
            aria-selected={tab === p}
            onClick={() => setTab(p)}
            className={cx('rounded-full px-3 py-1.5 text-sm ring-1', tab === p ? 'bg-brand-700 text-white ring-brand-700' : 'bg-white text-ink-700 ring-ink-200 hover:bg-ink-50')}
          >
            {LEGAL_LABELS[p]}
          </button>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <Field label="Judul halaman"><Input value={page.title} onChange={(e) => setPage({ title: e.target.value })} /></Field>
          <Field
            label="Isi"
            hint="Baris '## ' = subjudul, '- ' = poin, baris kosong = paragraf baru. {{businessName}}, {{whatsapp}}, {{email}}, {{website}} diisi otomatis dari Setting Umum. Teks di antara [[ ]] tampil kuning sebagai pengingat."
          >
            <TextArea rows={28} value={page.body} onChange={(e) => setPage({ body: e.target.value })} className="font-mono text-xs" />
          </Field>
          <p className="text-xs text-ink-500">
            Alamat di website: <code>/kebijakan/{LEGAL_SLUGS[tab]}</code>
          </p>
        </Card>
        <Card>
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-500">Pratinjau</p>
          <h2 className="mb-4 text-2xl font-bold">{page.title}</h2>
          <LegalText body={preview} />
        </Card>
      </div>
    </SettingsShell>
  );
}
