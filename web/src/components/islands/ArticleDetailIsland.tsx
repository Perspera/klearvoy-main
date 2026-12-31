import { useEffect, useState } from 'preact/hooks';
import { resolveImageUrl } from '../../lib/media';
import { localeHref, type Lang } from '../../i18n';

interface Props {
  kind: 'cases' | 'news';
  lang: Lang;
  initialItem: any | null;
  liveFallback?: boolean;
  labels: {
    back: string;
    inquire: string;
    relatedTitle: string;
    notFound: string;
    inquireSubject: string;
    inquireMessage: string;
    categoryMap: Record<string, string>;
  };
}

function fmtDate(raw: string, lang: string): string {
  if (!raw) return '';
  try {
    return new Intl.DateTimeFormat(lang, { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(raw));
  } catch {
    return raw.slice(0, 10);
  }
}

export default function ArticleDetailIsland({ kind, lang, initialItem, liveFallback = false, labels }: Props) {
  const [item, setItem] = useState<any | null>(initialItem);
  const [related, setRelated] = useState<any[]>([]);
  const [loading, setLoading] = useState(liveFallback && !initialItem);
  const [notFound, setNotFound] = useState(false);

  const isCase = kind === 'cases';

  useEffect(() => {
    let active = true;
    let targetId = initialItem?.id || '';
    if (!targetId) {
      const re = isCase ? /\/cases\/([^/]+)/ : /\/news\/([^/]+)/;
      const m = window.location.pathname.match(re);
      if (m && m[1] && m[1] !== 'item') {
        try {
          targetId = decodeURIComponent(m[1]);
        } catch {
          targetId = '';
        }
      }
    }
    if (!targetId) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    fetch(`/api/klearvoy/public/${kind}/${encodeURIComponent(targetId)}?lang=${encodeURIComponent(lang)}`)
      .then(async (r) => {
        if (!active) return null;
        if (r.status === 404) {
          setNotFound(true);
          return null;
        }
        const j = await r.json().catch(() => null);
        if (!active) return null;
        if (j?.success && j.data) {
          setItem(j.data);
          document.title = `${j.data.title} | Klearvoy`;
          return j.data;
        }
        return null;
      })
      .then((cur) => {
        if (!active || !cur) return;
        const filterKey = isCase ? 'sector' : 'category';
        const filterVal = isCase ? cur.sector : cur.category;
        const qs = new URLSearchParams({ lang, size: '4' });
        if (filterVal) qs.set(filterKey, filterVal);
        return fetch(`/api/klearvoy/public/${kind}?${qs.toString()}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((j) => {
            if (!active) return;
            if (j?.success && Array.isArray(j.data?.items)) {
              setRelated(j.data.items.filter((x: any) => x.id !== cur.id).slice(0, 3));
            }
          });
      })
      .catch(() => {
        if (active && !initialItem) setNotFound(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [kind, lang, initialItem?.id]);

  if (loading) return <div class="py-20 text-center text-sm text-muted">...</div>;
  if (notFound || !item) {
    return (
      <div class="py-20 text-center">
        <h1 class="text-h2 text-ink">{labels.notFound}</h1>
        <a href={localeHref(lang, `/${kind}`)} class="btn-primary mt-6 inline-flex">{labels.back}</a>
      </div>
    );
  }

  const tagRaw = isCase ? item.sector : item.category;
  const tagLabel = labels.categoryMap[(tagRaw || '').toLowerCase()] || tagRaw || '';
  const bodyText = isCase ? item.description : item.content;
  const showSummary = !isCase && item.summary && item.summary.trim() !== (item.content || '').trim();
  const pageUrl = typeof window !== 'undefined' ? window.location.href : '';
  const inquireHref = `${localeHref(lang, '/contact')}?type=project&subject=${encodeURIComponent(
    labels.inquireSubject,
  )}&message=${encodeURIComponent(
    labels.inquireMessage
      .replace('{{name}}', item.title || '')
      .replace('{{sector}}', tagLabel || '') +
      (pageUrl ? `\n${pageUrl}` : ''),
  )}`;

  return (
    <article class="mx-auto max-w-4xl px-6 py-12 lg:px-8">
      <a href={localeHref(lang, `/${kind}`)} class="text-sm font-medium text-accent-deep hover:underline">
        ← {labels.back}
      </a>
      <div class="mt-4 flex flex-wrap items-center gap-3 text-caption">
        {tagLabel && <span class="rounded-full bg-accent-soft px-3 py-1 font-semibold text-accent-deep">{tagLabel}</span>}
        {item.published_at && <time class="text-muted">{fmtDate(item.published_at, lang)}</time>}
      </div>
      <h1 class="mt-3 text-h1 text-ink">{item.title}</h1>
      {showSummary && <p class="mt-4 text-lg leading-relaxed text-slate">{item.summary}</p>}
      {item.image && (
        <div class={`mt-8 overflow-hidden rounded-2xl border border-border bg-surface ${isCase ? 'aspect-[4/3]' : 'aspect-[16/9]'}`}>
          <img
            src={resolveImageUrl(item.image)}
            alt={item.title}
            class={`h-full w-full ${isCase ? 'object-contain p-4' : 'object-cover'}`}
          />
        </div>
      )}
      {bodyText && (
        <div class="mt-8 whitespace-pre-line text-body leading-relaxed text-slate">
          {bodyText}
        </div>
      )}
      <div class="mt-10 border-t border-[var(--border-soft)] pt-8">
        <a href={inquireHref} class="btn-primary rounded-full px-7">
          {labels.inquire} →
        </a>
      </div>

      {related.length > 0 && (
        <div class="mt-14 border-t border-[var(--border-soft)] pt-10">
          <h2 class="mb-6 text-h3 text-ink">{labels.relatedTitle}</h2>
          <div class="grid grid-cols-1 gap-5 sm:grid-cols-3">
            {related.map((r) => (
              <a key={r.id} href={localeHref(lang, `/${kind}/${encodeURIComponent(r.id)}`)} class="card overflow-hidden bg-white p-4">
                <p class="text-caption font-semibold text-accent-deep">
                  {labels.categoryMap[(isCase ? r.sector : r.category || '').toLowerCase()] || (isCase ? r.sector : r.category)}
                </p>
                <h3 class="mt-1 line-clamp-2 text-sm font-semibold text-ink">{r.title}</h3>
              </a>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}
