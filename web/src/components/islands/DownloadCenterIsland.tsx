import { useEffect, useState } from 'preact/hooks';
import type { MediaFileItem } from '../../lib/api';
import { localeHref, type Lang } from '../../i18n';

interface Labels {
  download: string;
  searchPlaceholder: string;
  noResults: string;
  loginRequired: string;
  loginCta: string;
}

interface Props {
  lang: Lang;
  initialFiles: MediaFileItem[];
  labels: Labels;
}

function formatSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default function DownloadCenterIsland({ lang, initialFiles, labels }: Props) {
  const [files, setFiles] = useState<MediaFileItem[]>(initialFiles);
  const [q, setQ] = useState('');
  const [notice, setNotice] = useState('');
  const [needLogin, setNeedLogin] = useState(false);

  useEffect(() => {
    if (initialFiles.length === 0) {
      fetch('/api/klearvoy/public/files')
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (j?.success && Array.isArray(j.data?.items)) setFiles(j.data.items);
        })
        .catch(() => {});
    }
  }, []);

  async function handleDownload(file: MediaFileItem) {
    setNotice('');
    setNeedLogin(false);
    try {
      const res = await fetch(`/api/klearvoy/files/${encodeURIComponent(file.id)}/download-url`, {
        credentials: 'include',
      });
      if (res.status === 401 || res.status === 403) {
        setNeedLogin(true);
        setNotice(labels.loginRequired);
        return;
      }
      const json = await res.json();
      if (json?.success && json.data?.url) {
        window.open(json.data.url, '_blank', 'noopener,noreferrer');
      } else {
        setNotice(json?.error?.message || 'Download unavailable.');
      }
    } catch {
      setNotice('Download unavailable.');
    }
  }

  const filtered = files.filter((f) => {
    if (!q.trim()) return true;
    const kw = q.toLowerCase();
    return (
      f.original_name.toLowerCase().includes(kw) ||
      (f.business_type || '').toLowerCase().includes(kw)
    );
  });

  return (
    <div class="space-y-4">
      <input
        type="search"
        value={q}
        onInput={(e) => setQ((e.target as HTMLInputElement).value)}
        placeholder={labels.searchPlaceholder}
        class="w-full max-w-md rounded-xl border border-border bg-white px-4 py-2.5 text-sm text-ink"
      />

      {notice && (
        <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span>{notice}</span>
          {needLogin && (
            <a href={localeHref(lang, '/login')} class="btn-primary py-2 text-xs">
              {labels.loginCta}
            </a>
          )}
        </div>
      )}

      {filtered.length === 0 ? (
        <p class="rounded-2xl border border-border bg-white p-8 text-center text-sm text-slate">
          {labels.noResults}
        </p>
      ) : (
        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((f) => (
            <div key={f.id} class="card flex items-center justify-between gap-4 p-5">
              <div class="min-w-0">
                <p class="truncate font-display text-sm font-semibold text-ink">
                  {f.original_name}
                </p>
                <p class="mt-1 text-xs text-muted">
                  {(f.suffix || f.file_type || 'FILE').toUpperCase()} · {formatSize(f.file_size)}
                  {f.sensitive ? ' · Login' : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDownload(f)}
                class="btn-secondary shrink-0 px-4 py-2 text-xs"
              >
                {labels.download}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
