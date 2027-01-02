import { useEffect, useState } from 'preact/hooks';
import type { MediaFileItem, SeriesItem } from '../../lib/api';
import { FACTORY_VIDEOS, resolveCatalogUrl, resolveVideoUrl } from '../../lib/media';
import { localeHref, type Lang } from '../../i18n';

interface Labels {
  download: string;
  searchPlaceholder: string;
  noResults: string;
  loginRequired: string;
  loginCta: string;
  allTab: string;
  catalogTab: string;
  videoTab: string;
  filesTab: string;
  catalogType: string;
  videoType: string;
  catalog1Name: string;
  catalog1Desc: string;
  catalog2Name: string;
  catalog2Desc: string;
  videoTitles: Record<string, string>;
  previewVideo: string;
  closePreview: string;
  productResources: string;
  viewAllProducts: string;
  emailTitle: string;
  emailHint: string;
  emailLabel: string;
  emailInvalid: string;
  saveFailed: string;
  companyOptional: string;
  submitAndDownload: string;
  skipAndDownload: string;
  submitting: string;
}

interface Props {
  lang: Lang;
  initialFiles: MediaFileItem[];
  series: SeriesItem[];
  labels: Labels;
}

function formatSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default function DownloadCenterIsland({ lang, initialFiles, series, labels }: Props) {
  const [files, setFiles] = useState<MediaFileItem[]>(initialFiles);
  const [tab, setTab] = useState<'all' | 'catalogs' | 'videos' | 'files'>('all');
  const [q, setQ] = useState('');
  const [notice, setNotice] = useState('');
  const [needLogin, setNeedLogin] = useState(false);

  const [pendingCatalog, setPendingCatalog] = useState<{ title: string; url: string } | null>(null);
  const [leadEmail, setLeadEmail] = useState('');
  const [leadCompany, setLeadCompany] = useState('');
  const [leadError, setLeadError] = useState('');
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [activeVideo, setActiveVideo] = useState<{ title: string; src: string } | null>(null);

  useEffect(() => {
    // Always fetch live file list so admin uploads/deletes appear immediately
    fetch('/api/klearvoy/public/files')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.success && Array.isArray(j.data?.items)) setFiles(j.data.items);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!pendingCatalog && !activeVideo) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPendingCatalog(null);
        setActiveVideo(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pendingCatalog, activeVideo]);

  const catalogs = [
    {
      title: labels.catalog1Name,
      desc: labels.catalog1Desc,
      thumb: '/assets/images/products/engineering-solution-scene.png',
      size: '3.5 MB',
      url: resolveCatalogUrl('new-klearvoy-catalog-2026.pdf'),
    },
    {
      title: labels.catalog2Name,
      desc: labels.catalog2Desc,
      thumb: '/assets/images/products/wardrobe-handle-butterfly.png',
      size: '3.8 MB',
      url: resolveCatalogUrl('closet-accessories.pdf'),
    },
  ];

  async function handleFileDownload(file: MediaFileItem) {
    setNotice('');
    setNeedLogin(false);
    // Pre-open tab synchronously under user gesture so Safari/popup blockers allow opening signed URLs.
    const popup = window.open('', '_blank', 'noopener,noreferrer');
    try {
      const res = await fetch(`/api/klearvoy/files/${encodeURIComponent(file.id)}/download-url`, {
        credentials: 'include',
      });
      if (res.status === 401 || res.status === 403) {
        popup?.close();
        setNeedLogin(true);
        setNotice(labels.loginRequired);
        return;
      }
      const json = await res.json();
      if (json?.success && json.data?.url) {
        if (popup) popup.location.href = json.data.url;
        else window.location.href = json.data.url;
      } else {
        popup?.close();
        setNotice(json?.error?.message || 'Download unavailable.');
      }
    } catch {
      popup?.close();
      setNotice('Download unavailable.');
    }
  }

  async function submitLeadAndDownload(e: Event) {
    e.preventDefault();
    if (!pendingCatalog) return;
    const targetUrl = pendingCatalog.url;
    const title = pendingCatalog.title;
    const email = leadEmail.trim();
    const company = leadCompany.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      setLeadError(labels.emailInvalid);
      return;
    }
    setLeadError('');
    setNotice('');
    setNeedLogin(false);
    setLeadSubmitting(true);
    // Open popup synchronously inside the user gesture so Safari allows navigation after await.
    const popup = window.open('', '_blank', 'noopener,noreferrer');
    const leadName = company.length >= 2 ? company : 'Catalog Downloader';
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 4000);
    let saved = false;
    try {
      const res = await fetch('/api/klearvoy/public/contacts', {
        method: 'POST',
        keepalive: true,
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: leadName,
          email,
          company,
          subject: 'Catalog Download',
          message: `Downloaded catalog: ${title}`,
        }),
      });
      saved = res.ok;
    } catch {
      saved = false;
    } finally {
      window.clearTimeout(timer);
    }
    if (!saved) {
      setNotice(labels.saveFailed);
    }
    setLeadSubmitting(false);
    setPendingCatalog(null);
    setLeadEmail('');
    setLeadCompany('');
    setLeadError('');
    if (popup) popup.location.href = targetUrl;
    else window.location.href = targetUrl;
  }

  const kw = q.trim().toLowerCase();
  const visibleCatalogs = (tab === 'all' || tab === 'catalogs')
    ? catalogs.filter((c) => !kw || `${c.title} ${c.desc}`.toLowerCase().includes(kw))
    : [];
  const visibleVideos = (tab === 'all' || tab === 'videos')
    ? FACTORY_VIDEOS.map((v) => ({
        key: v.key,
        title: labels.videoTitles[v.key] || v.key,
        src: resolveVideoUrl(v.src.split('/').pop() || `${v.captions}.mp4`),
      })).filter((v) => !kw || v.title.toLowerCase().includes(kw))
    : [];
  const visibleFiles = (tab === 'all' || tab === 'files')
    ? files.filter((f) => !kw || `${f.original_name} ${f.business_type || ''}`.toLowerCase().includes(kw))
    : [];

  return (
    <div class="space-y-12">
      {/* Category filter + search */}
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-soft)] pb-4">
        <div class="flex flex-wrap gap-2">
          {[
            ['all', labels.allTab],
            ['catalogs', labels.catalogTab],
            ['videos', labels.videoTab],
            ['files', labels.filesTab],
          ].map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k as any)}
              class={`min-h-9 cursor-pointer rounded-full px-4 text-xs font-medium transition-colors ${
                tab === k ? 'bg-accent text-white' : 'bg-surface text-slate hover:bg-accent-soft hover:text-accent-deep'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={q}
          onInput={(e) => setQ((e.target as HTMLInputElement).value)}
          placeholder={labels.searchPlaceholder}
          class="w-full max-w-xs rounded-full border border-border bg-white px-4 py-2 text-xs text-ink"
        />
      </div>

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

      {/* Catalog PDFs with thumbnails, size badge & EmailCaptureModal trigger */}
      {visibleCatalogs.length > 0 && (
        <div class="grid grid-cols-1 gap-6 md:grid-cols-2">
          {visibleCatalogs.map((c) => (
            <div key={c.title} class="card flex flex-col overflow-hidden bg-white sm:flex-row">
              <div class="h-44 w-full shrink-0 bg-surface sm:h-auto sm:w-44">
                <img src={c.thumb} alt={c.title} class="h-full w-full object-cover" loading="lazy" />
              </div>
              <div class="flex flex-1 flex-col p-6">
                <div class="flex items-center gap-2 text-[11px] font-semibold uppercase">
                  <span class="rounded-full bg-accent-soft px-2.5 py-0.5 text-accent-deep">{labels.catalogType}</span>
                  <span class="text-muted">PDF · {c.size}</span>
                </div>
                <h2 class="mt-2 text-h4 text-ink">{c.title}</h2>
                <p class="mt-2 text-body-sm text-slate">{c.desc}</p>
                <button
                  type="button"
                  onClick={() => setPendingCatalog({ title: c.title, url: c.url })}
                  class="btn-primary mt-auto pt-3 self-start min-h-10 rounded-full px-5 text-xs cursor-pointer"
                  style="margin-top:16px;padding-top:8px;padding-bottom:8px"
                >
                  {labels.download} PDF
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Factory Videos + preview modal */}
      {visibleVideos.length > 0 && (
        <div>
          <h2 class="mb-4 text-h3 text-ink">{labels.videoTab}</h2>
          <div class="grid grid-cols-1 gap-6 md:grid-cols-3">
            {visibleVideos.map((v) => (
              <div key={v.key} class="card overflow-hidden bg-white">
                <div class="relative aspect-video bg-zinc-950">
                  <img src="/assets/images/company/production-equipment-reference.png" alt={v.title} class="h-full w-full object-cover opacity-70" loading="lazy" />
                  <button
                    type="button"
                    aria-label={`${labels.previewVideo}: ${v.title}`}
                    onClick={() => setActiveVideo({ title: v.title, src: v.src })}
                    class="absolute inset-0 flex cursor-pointer items-center justify-center"
                  >
                    <span class="flex h-14 w-14 items-center justify-center rounded-full bg-white/90 text-ink shadow-xl">
                      <svg class="h-6 w-6 ms-0.5" fill="currentColor" viewBox="0 0 20 20"><path d="M6.3 2.84A1.5 1.5 0 004 4.11v11.78a1.5 1.5 0 002.3 1.27l9.34-5.89a1.5 1.5 0 000-2.54L6.3 2.84z" /></svg>
                    </span>
                  </button>
                </div>
                <div class="flex items-center justify-between gap-2 p-4">
                  <span class="text-sm font-semibold text-ink">{v.title}</span>
                  <span class="rounded-full bg-surface px-2 py-0.5 text-[10px] font-medium text-muted">{labels.videoType}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Dynamic uploaded media files */}
      {visibleFiles.length > 0 && (
        <div>
          <h2 class="mb-4 text-h3 text-ink">{labels.filesTab}</h2>
          <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
            {visibleFiles.map((f) => (
              <div key={f.id} class="card flex items-center justify-between gap-4 bg-white p-5">
                <div class="min-w-0">
                  <p class="truncate font-display text-sm font-semibold text-ink">{f.original_name}</p>
                  <p class="mt-1 text-xs text-muted">
                    {(f.suffix || f.file_type || 'FILE').toUpperCase()} · {formatSize(f.file_size)}
                  </p>
                </div>
                <button type="button" onClick={() => handleFileDownload(f)} class="btn-secondary shrink-0 px-4 py-2 text-xs cursor-pointer">
                  {labels.download}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {visibleCatalogs.length === 0 && visibleVideos.length === 0 && visibleFiles.length === 0 && (
        <p class="rounded-2xl border border-border bg-white p-8 text-center text-sm text-slate">{labels.noResults}</p>
      )}

      {/* Product Series quick-links */}
      {series.length > 0 && (
        <div class="rounded-2xl border border-border bg-surface p-6">
          <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 class="text-h4 text-ink">{labels.productResources}</h2>
            <a href={localeHref(lang, '/products')} class="text-xs font-semibold text-accent-deep hover:underline">
              {labels.viewAllProducts} →
            </a>
          </div>
          <div class="flex flex-wrap gap-2">
            {series.map((s) => (
              <a
                key={s.slug}
                href={localeHref(lang, `/series/${encodeURIComponent(s.slug)}`)}
                class="rounded-full border border-border bg-white px-4 py-2 text-xs font-medium text-ink hover:border-accent hover:bg-accent-soft hover:text-accent-deep"
              >
                {s.name}
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Email Capture Modal */}
      {pendingCatalog && (
        <div role="dialog" aria-modal="true" class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => { setPendingCatalog(null); setLeadError(''); }}>
          <div class="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 class="text-h4 text-ink">{pendingCatalog.title}</h3>
            <p class="mt-1.5 text-xs text-slate">{labels.emailTitle}</p>
            <form onSubmit={submitLeadAndDownload} noValidate class="mt-4 space-y-3">
              <label class="block text-xs font-medium text-ink">
                {labels.emailLabel}
                <input
                  type="email"
                  required
                  value={leadEmail}
                  onInput={(e) => { setLeadEmail((e.target as HTMLInputElement).value); if (leadError) setLeadError(''); }}
                  placeholder="buyer@company.com"
                  class="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
                />
              </label>
              {leadError && <p role="alert" class="text-xs text-red-600">{leadError}</p>}
              <label class="block text-xs font-medium text-ink">
                {labels.companyOptional}
                <input
                  type="text"
                  value={leadCompany}
                  onInput={(e) => setLeadCompany((e.target as HTMLInputElement).value)}
                  class="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
                />
              </label>
              <p class="text-[11px] text-muted">{labels.emailHint}</p>
              <div class="flex flex-col gap-2 pt-2">
                <button type="submit" disabled={leadSubmitting} class="btn-primary w-full rounded-full text-xs cursor-pointer">
                  {leadSubmitting ? labels.submitting : labels.submitAndDownload}
                </button>
                <a
                  href={pendingCatalog.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setPendingCatalog(null)}
                  class="py-1.5 text-center text-xs font-medium text-muted hover:text-accent-deep"
                >
                  {labels.skipAndDownload}
                </a>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Video Preview Modal */}
      {activeVideo && (
        <div role="dialog" aria-modal="true" class="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4" onClick={() => setActiveVideo(null)}>
          <div class="relative w-full max-w-3xl" onClick={(e) => e.stopPropagation()}>
            <div class="mb-2 flex items-center justify-between text-white">
              <span class="text-sm font-semibold">{activeVideo.title}</span>
              <button type="button" aria-label={labels.closePreview} onClick={() => setActiveVideo(null)} class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/15 hover:bg-white/25">×</button>
            </div>
            <video src={activeVideo.src} controls autoPlay class="max-h-[78vh] w-full rounded-xl bg-black" />
          </div>
        </div>
      )}
    </div>
  );
}
