import { useEffect, useState } from 'preact/hooks';
import type { CaseItem } from '../../lib/api';
import { resolveImageUrl } from '../../lib/media';
import { localeHref, type Lang } from '../../i18n';

interface Labels {
  all: string;
  showingCount: string;
  emptyTitle: string;
  emptyHint: string;
  contactUs: string;
  browseProducts: string;
  sectors: Record<string, string>;
  prevPage: string;
  nextPage: string;
}

interface Props {
  lang: Lang;
  initialItems: CaseItem[];
  labels: Labels;
}

export default function CasesListIsland({ lang, initialItems, labels }: Props) {
  const [allItems, setAllItems] = useState<CaseItem[]>(initialItems);
  const [sector, setSector] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 9;

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('sector')) setSector(sp.get('sector') || '');
    if (sp.get('page')) setPage(Math.max(1, parseInt(sp.get('page') || '1', 10) || 1));
    fetch(`/api/klearvoy/public/cases?lang=${encodeURIComponent(lang)}&size=100`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.success && Array.isArray(j.data?.items)) setAllItems(j.data.items);
      })
      .catch(() => {});
  }, [lang]);

  function selectSector(next: string) {
    setSector(next);
    setPage(1);
    const sp = new URLSearchParams();
    if (next) sp.set('sector', next);
    const qs = sp.toString();
    window.history.replaceState({}, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
  }

  const sectorKeys = Array.from(new Set(allItems.map((c) => c.sector).filter(Boolean)));
  const filtered = sector ? allItems.filter((c) => c.sector.toLowerCase() === sector.toLowerCase()) : allItems;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  return (
    <div>
      {sectorKeys.length > 0 && (
        <div class="mb-8 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-soft)] pb-4">
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => selectSector('')}
              class={`min-h-9 cursor-pointer rounded-full px-4 text-xs font-medium transition-colors ${
                !sector ? 'bg-accent text-white' : 'bg-surface text-slate hover:bg-accent-soft hover:text-accent-deep'
              }`}
            >
              {labels.all} ({allItems.length})
            </button>
            {sectorKeys.map((s) => {
              const cnt = allItems.filter((c) => c.sector === s).length;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => selectSector(s)}
                  class={`min-h-9 cursor-pointer rounded-full px-4 text-xs font-medium transition-colors ${
                    sector === s ? 'bg-accent text-white' : 'bg-surface text-slate hover:bg-accent-soft hover:text-accent-deep'
                  }`}
                >
                  {labels.sectors[s.toLowerCase()] || s} ({cnt})
                </button>
              );
            })}
          </div>
          <span class="text-xs text-muted">
            {labels.showingCount.replace('{{shown}}', String(paged.length)).replace('{{total}}', String(filtered.length))}
          </span>
        </div>
      )}

      {paged.length === 0 ? (
        <div class="rounded-2xl border border-border bg-surface p-12 text-center">
          <h2 class="text-h3 text-ink">{labels.emptyTitle}</h2>
          <p class="mt-2 text-sm text-slate">{labels.emptyHint}</p>
          <div class="mt-6 flex flex-wrap justify-center gap-3">
            <a href={localeHref(lang, '/products')} class="btn-secondary">{labels.browseProducts}</a>
            <a href={localeHref(lang, '/contact')} class="btn-primary">{labels.contactUs}</a>
          </div>
        </div>
      ) : (
        <div class="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {paged.map((item) => (
            <a
              key={item.id}
              href={localeHref(lang, `/cases/${encodeURIComponent(item.id)}`)}
              class="card group flex h-full flex-col overflow-hidden bg-white"
            >
              <div class="aspect-[4/3] w-full overflow-hidden bg-surface">
                {item.image ? (
                  <img
                    src={resolveImageUrl(item.image)}
                    alt={item.title}
                    loading="lazy"
                    class="h-full w-full object-contain p-3 transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div class="flex h-full w-full items-center justify-center text-muted">
                    <span class="text-xs font-medium">{labels.sectors[item.sector.toLowerCase()] || item.sector || 'KLEARVOY'}</span>
                  </div>
                )}
              </div>
              <div class="flex flex-1 flex-col p-5">
                {item.sector && (
                  <span class="text-caption font-semibold text-accent-deep">
                    {labels.sectors[item.sector.toLowerCase()] || item.sector}
                  </span>
                )}
                <h2 class="mt-1 line-clamp-2 text-h4 text-ink group-hover:text-accent-deep">{item.title}</h2>
                {item.description && <p class="mt-2 line-clamp-3 text-body-sm text-slate">{item.description}</p>}
              </div>
            </a>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div class="mt-10 flex items-center justify-center gap-3">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} class="btn-secondary min-h-10 rounded-full px-4 text-xs cursor-pointer disabled:opacity-40">{labels.prevPage}</button>
          <span class="text-xs text-muted">{page} / {totalPages}</span>
          <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} class="btn-secondary min-h-10 rounded-full px-4 text-xs cursor-pointer disabled:opacity-40">{labels.nextPage}</button>
        </div>
      )}
    </div>
  );
}
