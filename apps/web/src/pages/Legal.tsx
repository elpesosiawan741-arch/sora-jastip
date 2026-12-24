import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Alert, LegalText, PageLoader, api, errorMessage } from '@sora/client';
import { LEGAL_LABELS, LEGAL_PAGES, LEGAL_SLUGS, formatDateTime } from '@sora/shared';
import { AnalyticsPolicy } from '../components/AnalyticsPolicy';
import { SiteHeader } from '../components/SiteHeader';
import { SiteFooter } from '../components/SiteFooter';

interface LegalResponse {
  page: string;
  title: string;
  body: string;
  updatedAt: string | null;
}

export function LegalPage() {
  const { slug = '' } = useParams();
  const [data, setData] = useState<LegalResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setData(null);
    setError(null);
    api<LegalResponse>(`/public/legal/${encodeURIComponent(slug)}`, { auth: false })
      .then((d) => {
        setData(d);
        document.title = `${d.title} · Sora Jastip`;
      })
      .catch((e) => setError(errorMessage(e)));
  }, [slug]);

  return (
    <div className="flex min-h-screen flex-col bg-washi">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
        <nav className="mb-6 flex flex-wrap gap-2 text-sm" aria-label="Halaman kebijakan">
          {LEGAL_PAGES.map((p) => (
            <Link
              key={p}
              to={`/kebijakan/${LEGAL_SLUGS[p]}`}
              className={`rounded-full px-3 py-1 ring-1 ${LEGAL_SLUGS[p] === slug ? 'bg-brand-700 text-white ring-brand-700' : 'text-ink-700 ring-ink-200 hover:bg-ink-50'}`}
            >
              {LEGAL_LABELS[p]}
            </Link>
          ))}
        </nav>
        {error && <Alert tone="error">{error}</Alert>}
        {!data && !error && <PageLoader />}
        {data && (
          <article>
            <h1 className="text-3xl font-bold tracking-tight">{data.title}</h1>
            {data.updatedAt && <p className="mt-1 text-sm text-ink-500">Terakhir diperbarui {formatDateTime(data.updatedAt)}</p>}
            <div className="mt-6">
              <LegalText body={data.body} />
              {data.page === 'privacy' && <AnalyticsPolicy />}
            </div>
          </article>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
