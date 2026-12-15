import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Alert, Card, PageLoader, api, errorMessage } from '@sora/client';
import { clearCapture, readCapture } from '../lib/captureBookmark';

/**
 * One import per captured page, even when this page mounts twice (login check finishing, route remount):
 * a second mount reuses the request already running instead of creating a duplicate draft.
 */
let running: { key: string; request: Promise<{ id: string }> } | null = null;
function importOnce(capture: Record<string, unknown>) {
  const key = JSON.stringify(capture);
  if (running?.key !== key) running = { key, request: api<{ id: string }>('/admin/products/import-page', { body: capture }) };
  return running.request;
}

/** Landing page of the "Kirim ke Sora" bookmark: turns the captured page into a draft product. */
export function ProductImportPage() {
  const navigate = useNavigate();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [capture] = useState(() => readCapture());

  useEffect(() => {
    if (!capture || started.current) return;
    started.current = true;
    importOnce(capture)
      .then((p) => {
        clearCapture();
        navigate(`/products/${p.id}`, { replace: true });
      })
      .catch((e) => {
        clearCapture();
        setError(errorMessage(e));
      });
  }, [capture, navigate]);

  if (!capture) {
    return (
      <Card className="space-y-2">
        <h1 className="text-lg font-semibold">Tidak ada data produk</h1>
        <p className="text-sm text-ink-600">Buka halaman produk di marketplace, lalu klik bookmark "Kirim ke Sora".</p>
        <Link to="/products" className="text-sm text-brand-700 underline">
          Kembali ke Produk Toko
        </Link>
      </Card>
    );
  }
  if (error) {
    return (
      <div className="space-y-3">
        <Alert tone="error">{error}</Alert>
        <Link to="/products" className="text-sm text-brand-700 underline">
          Kembali ke Produk Toko
        </Link>
      </div>
    );
  }
  return (
    <Card className="space-y-3">
      <h1 className="text-lg font-semibold">Membuat draft produk…</h1>
      <p className="break-all text-sm text-ink-600">{String(capture.name || capture.url || '')}</p>
      <p className="text-sm text-ink-500">Biasanya 10 sampai 40 detik: mengunduh foto dan menjalankan AI.</p>
      <PageLoader />
    </Card>
  );
}
