import { useEffect, useState } from 'preact/hooks';
import type { NewsItem } from '../../lib/api';
import { resolveImageUrl } from '../../lib/media';
import { localeHref, type Lang } from '../../i18n';

interface Props {
  lang: Lang;
  initialItems: NewsItem[];
  labels: {
    eyebrow: string;
    title: string;
    subtitle: string;
    viewAll: string;
    categories: Record<string, string>;
  };
}

function fmtDate(raw: string, lang: string): string {
  if (!raw) return '';
  try {
    return new Intl.DateTimeFormat(lang, { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(raw));
  } catch {
    return raw.slice(0, 10);
  }
}

export default function HomeLiveNewsIsland({ lang, initialItems, labels }: Props) {
  const [items, setItems] = useState<NewsItem[]>(initialItems);

  useEffect(() => {
    fetch(`/api/klearvoy/public/news?lang=${encodeURIComponent(lang)}&size=3`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.success && Array.isArray(j.data?.items)) {
          setItems(j.data.items.slice(0, 3));
        }
      })
      .catch(() => {});
  }, [lang]);

  if (items.length === 0) return null;

  return (
    <section class="bg-white px-6 py-20 lg:px-8">
      <div class="mx-auto max-w-7xl">
        <div class="mb-10">
          <p class="mb-3 flex items-center gap-3 text-caption font-medium uppercase tracking-[0.2em] text-zinc-500">
            <span aria-hidden="true" class="inline-block h-px w-8 bg-accent"></span>
            {labels.eyebrow}
          </p>
          <div class="flex flex-wrap items-center justify-between gap-4">
            <h2 class="text-h2 text-ink md:text-h2-lg">{labels.title}</h2>
            <a href={localeHref(lang, '/news')} class="text-sm font-semibold text-accent-deep hover:text-accent">
              {labels.viewAll} →
            </a>
          </div>
          <p class="mt-3 max-w-2xl text-body-sm text-zinc-500">{labels.subtitle}</p>
        </div>

        <div class="grid grid-cols-1 gap-6 md:grid-cols-3">
          {items.map((item) => (
            <a
              key={item.id}
              href={localeHref(lang, `/news/${encodeURIComponent(item.id)}`)}
              class="card group flex h-full flex-col overflow-hidden"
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
                    <svg class="h-10 w-10 opacity-40" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10l6 6v8a2 2 0 01-2 2z" />
                    </svg>
                  </div>
                )}
              </div>
              <div class="flex flex-1 flex-col p-5">
                <div class="flex items-center justify-between gap-2 text-caption text-muted">
                  <span class="font-medium text-accent-deep">{labels.categories[item.category] || item.category}</span>
                  {item.published_at && <time dateTime={item.published_at}>{fmtDate(item.published_at, lang)}</time>}
                </div>
                <h3 class="mt-2 line-clamp-2 text-h4 text-ink group-hover:text-accent-deep">{item.title}</h3>
                {item.summary && <p class="mt-2 line-clamp-2 text-body-sm text-slate">{item.summary}</p>}
              </div>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
