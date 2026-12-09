import { useEffect, useState } from 'react';
import { getDownloadURL, ref } from 'firebase/storage';
import { fb } from '@sora/client';

export function StorageImage({ path, className }: { path: string; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    getDownloadURL(ref(fb().storage, path))
      .then((u) => alive && setUrl(u))
      .catch(() => alive && setUrl(null));
    return () => {
      alive = false;
    };
  }, [path]);
  if (!url) return <div className={`${className ?? ''} animate-pulse bg-ink-100`} />;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer">
      {path.toLowerCase().endsWith('.pdf') ? (
        <span className={`${className ?? ''} flex items-center justify-center bg-ink-100 text-xs font-semibold text-ink-600`}>PDF</span>
      ) : (
        <img src={url} alt="Foto produk" className={className} loading="lazy" />
      )}
    </a>
  );
}
