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
        <nav className="mb-10 flex flex-wrap gap-2 text-sm" aria-label="Halaman kebijakan">
          {LEGAL_PAGES.map((p) => (
            <Link
              key={p}
              to={`/kebijakan/${LEGAL_SLUGS[p]}`}
              className={`inline-flex min-h-10 items-center rounded-full px-4 font-medium ${LEGAL_SLUGS[p] === slug ? 'bg-ink-900 text-white' : 'bg-white text-ink-800 hover:bg-kinari'}`}
            >
              {LEGAL_LABELS[p]}
            </Link>
          ))}
        </nav>
        {error && <Alert tone="error">{error}</Alert>}
        {!data && !error && <PageLoader />}
        {data && (
          <article>
            <h1 className="text-4xl font-bold leading-tight text-ink-900 sm:text-5xl">{data.title}</h1>
            {data.updatedAt && <p className="mt-3 text-sm text-ink-600">Terakhir diperbarui {formatDateTime(data.updatedAt)}</p>}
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
