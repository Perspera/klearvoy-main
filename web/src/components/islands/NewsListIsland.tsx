import { useEffect, useState } from 'preact/hooks';
import type { NewsItem } from '../../lib/api';
import { resolveImageUrl } from '../../lib/media';
import { localeHref, type Lang } from '../../i18n';

interface Labels {
  all: string;
  featured: string;
  readMore: string;
  showingCount: string;
  emptyTitle: string;
  emptyHint: string;
  contactUs: string;
  browseProducts: string;
  categories: Record<string, string>;
  prevPage: string;
  nextPage: string;
}

interface Props {
  lang: Lang;
  initialItems: NewsItem[];
  labels: Labels;
}

function fmtDate(raw: string, lang: string): string {
  if (!raw) return '';
  try {
    return new Intl.DateTimeFormat(lang, { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(raw));
  } catch {
    return raw.slice(0, 10);
  }
}

export default function NewsListIsland({ lang, initialItems, labels }: Props) {
  const [allItems, setAllItems] = useState<NewsItem[]>(initialItems);
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 9;

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('category')) setCategory(sp.get('category') || '');
    if (sp.get('page')) setPage(Math.max(1, parseInt(sp.get('page') || '1', 10) || 1));
    fetch(`/api/klearvoy/public/news?lang=${encodeURIComponent(lang)}&size=100`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.success && Array.isArray(j.data?.items)) setAllItems(j.data.items);
      })
      .catch(() => {});
  }, [lang]);

  function selectCat(next: string) {
    setCategory(next);
    setPage(1);
    const sp = new URLSearchParams();
    if (next) sp.set('category', next);
    const qs = sp.toString();
    window.history.replaceState({}, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
  }

  const catKeys = Array.from(new Set(allItems.map((n) => n.category).filter(Boolean)));
  const filtered = category ? allItems.filter((n) => n.category.toLowerCase() === category.toLowerCase()) : allItems;
  const featuredItem = filtered.find((n) => n.featured) || null;
  const spotlight = page === 1 ? featuredItem : null;
  const gridSource = featuredItem ? filtered.filter((n) => n.id !== featuredItem.id) : filtered;
  const totalPages = Math.max(1, Math.ceil(gridSource.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = gridSource.slice((safePage - 1) * pageSize, safePage * pageSize);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  return (
    <div>
      {catKeys.length > 0 && (
        <div class="mb-8 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-soft)] pb-4">
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => selectCat('')}
              class={`min-h-9 cursor-pointer rounded-full px-4 text-xs font-medium transition-colors ${
                !category ? 'bg-accent text-white' : 'bg-surface text-slate hover:bg-accent-soft hover:text-accent-deep'
              }`}
            >
              {labels.all} ({allItems.length})
            </button>
            {catKeys.map((c) => {
              const cnt = allItems.filter((n) => n.category === c).length;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => selectCat(c)}
                  class={`min-h-9 cursor-pointer rounded-full px-4 text-xs font-medium transition-colors ${
                    category === c ? 'bg-accent text-white' : 'bg-surface text-slate hover:bg-accent-soft hover:text-accent-deep'
                  }`}
                >
                  {labels.categories[c.toLowerCase()] || c} ({cnt})
                </button>
              );
            })}
          </div>
          <span class="text-xs text-muted">
            {labels.showingCount.replace('{{shown}}', String(paged.length + (spotlight ? 1 : 0))).replace('{{total}}', String(filtered.length))}
          </span>
        </div>
      )}

      {spotlight && (
        <a
          href={localeHref(lang, `/news/${encodeURIComponent(spotlight.id)}`)}
          class="card group mb-10 grid grid-cols-1 overflow-hidden bg-white md:grid-cols-2"
        >
          <div class="aspect-[16/10] bg-surface md:aspect-auto">
            {spotlight.image ? (
              <img src={resolveImageUrl(spotlight.image)} alt={spotlight.title} class="h-full w-full object-cover" />
            ) : (
              <div class="flex h-full min-h-48 items-center justify-center text-muted">KLEARVOY</div>
            )}
          </div>
          <div class="flex flex-col justify-center p-8">
            <div class="flex items-center gap-2 text-xs">
              <span class="rounded-full bg-accent-soft px-2.5 py-0.5 font-semibold text-accent-deep">{labels.featured}</span>
              <span class="text-muted">{labels.categories[spotlight.category.toLowerCase()] || spotlight.category}</span>
              {spotlight.published_at && <time class="text-muted">{fmtDate(spotlight.published_at, lang)}</time>}
            </div>
            <h2 class="mt-3 text-h2 text-ink group-hover:text-accent-deep">{spotlight.title}</h2>
            {spotlight.summary && <p class="mt-3 line-clamp-3 text-body-sm text-slate">{spotlight.summary}</p>}
            <span class="mt-5 text-sm font-semibold text-accent-deep">{labels.readMore} →</span>
          </div>
        </a>
      )}

      {filtered.length === 0 ? (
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
              href={localeHref(lang, `/news/${encodeURIComponent(item.id)}`)}
              class="card group flex h-full flex-col overflow-hidden bg-white"
            >
              <div class="aspect-[16/10] w-full overflow-hidden bg-surface">
                {item.image ? (
                  <img
                    src={resolveImageUrl(item.image)}
                    alt={item.title}
                    loading="lazy"
                    class="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div class="flex h-full w-full items-center justify-center text-muted">
                    <svg class="h-10 w-10 opacity-40" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10l6 6v8a2 2 0 01-2 2z" /></svg>
                  </div>
                )}
              </div>
              <div class="flex flex-1 flex-col p-5">
                <div class="flex items-center justify-between gap-2 text-caption text-muted">
                  <span class="font-semibold text-accent-deep">{labels.categories[item.category.toLowerCase()] || item.category}</span>
                  {item.published_at && <time>{fmtDate(item.published_at, lang)}</time>}
                </div>
                <h2 class="mt-2 line-clamp-2 text-h4 text-ink group-hover:text-accent-deep">{item.title}</h2>
                {item.summary && <p class="mt-2 line-clamp-2 text-body-sm text-slate">{item.summary}</p>}
                <span class="mt-auto pt-4 text-xs font-semibold text-accent-deep">{labels.readMore} →</span>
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
