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
    return new Intl.DateTimeFormat(lang, { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(raw));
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

  const lead = items[0]!;
  const rest = items.slice(1, 3);

  return (
    <section class="bg-white py-20">
      <div class="mx-auto max-w-[1200px] px-6">
        <div class="mb-10 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p class="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-accent">
              {labels.eyebrow}
            </p>
            <h2 class="text-[32px] font-semibold tracking-[-0.025em] text-ink md:text-[38px]">
              {labels.title}
            </h2>
            <p class="mt-2 text-[15px] text-slate">{labels.subtitle}</p>
          </div>
          <a href={localeHref(lang, '/news')} class="btn-link shrink-0">
            {labels.viewAll} ›
          </a>
        </div>

        <div class="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
          <a
            href={localeHref(lang, `/news/${encodeURIComponent(lead.id)}`)}
            class={`kv-card group flex flex-col overflow-hidden bg-surface/70 ${
              rest.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'
            }`}
          >
            <div class="h-[260px] overflow-hidden bg-surface md:h-[300px]">
              {lead.image ? (
                <img
                  src={resolveImageUrl(lead.image)}
                  alt={lead.title}
                  loading="lazy"
                  class="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              ) : (
                <div class="flex h-full w-full items-center justify-center text-muted">
                  <svg class="h-10 w-10 opacity-40" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10l6 6v8a2 2 0 01-2 2z" />
                  </svg>
                </div>
              )}
            </div>
            <div class="flex flex-1 flex-col p-7">
              <div class="mb-2 flex items-center gap-3 text-xs text-slate">
                <span class="font-medium text-accent-deep">
                  {labels.categories[lead.category] || lead.category}
                </span>
                {lead.published_at && (
                  <time dateTime={lead.published_at} class="font-mono">
                    {fmtDate(lead.published_at, lang)}
                  </time>
                )}
              </div>
              <h3 class="mb-2 text-[20px] font-semibold leading-snug text-ink group-hover:text-accent-deep">
                {lead.title}
              </h3>
              {lead.summary && (
                <p class="line-clamp-3 text-sm leading-relaxed text-slate">{lead.summary}</p>
              )}
            </div>
          </a>

          {rest.length > 0 && (
            <div class="flex flex-col gap-6 lg:col-span-5">
              {rest.map((item) => (
                <a
                  key={item.id}
                  href={localeHref(lang, `/news/${encodeURIComponent(item.id)}`)}
                  class="kv-card group flex flex-1 flex-col overflow-hidden bg-surface/70 sm:flex-row"
                >
                  <div class="shrink-0 overflow-hidden bg-surface sm:w-40">
                    {item.image ? (
                      <img
                        src={resolveImageUrl(item.image)}
                        alt={item.title}
                        loading="lazy"
                        class="h-40 w-full object-cover transition-transform duration-500 group-hover:scale-105 sm:h-full"
                      />
                    ) : (
                      <div class="flex h-40 w-full items-center justify-center text-muted sm:h-full">
                        <svg class="h-8 w-8 opacity-40" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24" aria-hidden="true">
                          <path stroke-linecap="round" stroke-linejoin="round" d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10l6 6v8a2 2 0 01-2 2z" />
                        </svg>
                      </div>
                    )}
                  </div>
                  <div class="flex flex-col justify-center p-5">
                    <div class="mb-1.5 flex items-center gap-2.5 text-[11px] text-slate">
                      <span class="font-medium text-accent-deep">
                        {labels.categories[item.category] || item.category}
                      </span>
                      {item.published_at && (
                        <time dateTime={item.published_at} class="font-mono">
                          {fmtDate(item.published_at, lang)}
                        </time>
                      )}
                    </div>
                    <h3 class="mb-1.5 line-clamp-2 text-[15px] font-semibold leading-snug text-ink group-hover:text-accent-deep">
                      {item.title}
                    </h3>
                    {item.summary && (
                      <p class="line-clamp-2 text-xs leading-relaxed text-slate">{item.summary}</p>
                    )}
                  </div>
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
