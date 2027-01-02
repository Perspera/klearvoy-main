import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { ProductSummary } from '../../lib/api';
import { cleanDictDisplayName, cleanDictList, resolveImageUrl } from '../../lib/media';
import { useDialogA11y } from '../../lib/useDialogA11y';
import { EVENT_OPEN_SEARCH } from '../../lib/workspaceStore';
import { localeHref, type Lang } from '../../i18n';
import type { WorkspaceLabels } from '../../i18n/workspace';

interface Props {
  lang: Lang;
  labels: Pick<WorkspaceLabels, 'searchPlaceholder' | 'searchEmpty' | 'searchAllLink' | 'close'>;
}

export default function SpotlightSearchIsland({ lang, labels }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ProductSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [brokenImgs, setBrokenImgs] = useState<Record<string, boolean>>({});
  const [activeIdx, setActiveIdx] = useState(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const defaultResultsRef = useRef<ProductSummary[] | null>(null);
  const itemRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const closeDialog = useCallback(() => setOpen(false), []);

  useDialogA11y(open, dialogRef, closeDialog, '#kv-spotlight-input');

  useEffect(() => {
    const onOpen = () => {
      (window as any).__kvPendingSearch = false;
      setOpen(true);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener(EVENT_OPEN_SEARCH, onOpen);
    document.addEventListener('keydown', onKey);
    if ((window as any).__kvPendingSearch) {
      (window as any).__kvPendingSearch = false;
      setOpen(true);
    }
    return () => {
      window.removeEventListener(EVENT_OPEN_SEARCH, onOpen);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const kw = query.trim();
    if (!kw && defaultResultsRef.current) {
      setResults(defaultResultsRef.current);
      setActiveIdx(0);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      setSearchError(false);
      const size = kw ? 8 : 6;
      const qs = new URLSearchParams({ lang, page: '1', size: String(size) });
      if (kw) qs.set('q', kw);
      fetch(`/api/klearvoy/public/products?${qs.toString()}`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
        .then((json) => {
          if (!active) return;
          if (json?.success && Array.isArray(json.data?.items)) {
            setResults(json.data.items);
            setActiveIdx(0);
            if (!kw) defaultResultsRef.current = json.data.items;
          } else {
            setSearchError(true);
          }
        })
        .catch((err) => {
          if (!active || err?.name === 'AbortError') return;
          setSearchError(true);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, kw ? 200 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, lang]);

  useEffect(() => {
    if (!open) return;
    itemRefs.current[activeIdx]?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx, open]);

  if (!open) return null;

  const catalogSearchHref = query.trim()
    ? `${localeHref(lang, '/products')}?search=${encodeURIComponent(query.trim())}`
    : localeHref(lang, '/products');

  function onInputKeyDown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => (results.length ? (i + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => (results.length ? (i - 1 + results.length) % results.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = results[activeIdx];
      if (target) {
        window.location.href = localeHref(lang, `/products/${encodeURIComponent(target.id)}`);
      } else {
        window.location.href = catalogSearchHref;
      }
    }
  }

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={labels.searchPlaceholder}
      class="fixed inset-0 z-[80] flex items-start justify-center bg-black/35 p-4 pt-20 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div class="w-full max-w-xl overflow-hidden rounded-[22px] border border-black/10 bg-white/[0.97] p-4 shadow-2xl backdrop-blur-xl">
        <div class="flex items-center gap-2 rounded-xl bg-surface px-3 py-1">
          <svg class="h-4 w-4 shrink-0 text-muted" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path stroke-linecap="round" d="M20 20l-3.5-3.5" />
          </svg>
          <input
            ref={inputRef}
            id="kv-spotlight-input"
            name="search"
            type="text"
            autoComplete="off"
            value={query}
            onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
            onKeyDown={onInputKeyDown}
            placeholder={labels.searchPlaceholder}
            class="w-full bg-transparent py-2 text-sm text-ink placeholder:text-muted focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            class="shrink-0 cursor-pointer rounded-md border border-black/10 bg-white px-2 py-0.5 font-mono text-[10px] text-slate hover:text-ink"
          >
            {labels.close}
          </button>
        </div>

        <div class="mt-3 max-h-80 overflow-y-auto divide-y divide-black/[0.06]">
          {loading && results.length === 0 ? (
            <p class="py-8 text-center text-xs text-muted">...</p>
          ) : searchError ? (
            <p role="alert" class="py-8 text-center text-sm text-red-600">
              {labels.searchEmpty}
            </p>
          ) : results.length === 0 ? (
            <p class="py-8 text-center text-sm text-slate">{labels.searchEmpty}</p>
          ) : (
            results.map((p, idx) => {
              const rawImgs = Array.isArray(p.images) ? p.images : [];
              const cover = rawImgs.find((im) => im?.is_cover && im?.url) ?? rawImgs.find((im) => im?.url);
              const imgUrl = cover ? resolveImageUrl(cover) : '';
              const showImg = imgUrl && !brokenImgs[p.id];
              const subtitle = [
                cleanDictDisplayName(p.category?.name),
                cleanDictList(p.materials),
              ]
                .filter(Boolean)
                .join(' · ');
              return (
                <a
                  key={p.id}
                  ref={(el) => { itemRefs.current[idx] = el; }}
                  href={localeHref(lang, `/products/${encodeURIComponent(p.id)}`)}
                  onMouseEnter={() => setActiveIdx(idx)}
                  class={`flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 transition-colors ${
                    idx === activeIdx ? 'bg-surface' : 'hover:bg-surface'
                  }`}
                >
                  <div class="flex min-w-0 items-center gap-3">
                    {showImg ? (
                      <img
                        src={imgUrl}
                        alt=""
                        onError={() => setBrokenImgs((prev) => ({ ...prev, [p.id]: true }))}
                        class="h-10 w-10 shrink-0 rounded-lg bg-surface object-contain p-1"
                      />
                    ) : (
                      <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft font-mono text-[10px] font-semibold text-accent-deep">
                        SKU
                      </span>
                    )}
                    <div class="min-w-0">
                      <div class="truncate text-sm font-medium text-ink">{p.name}</div>
                      {subtitle && <div class="truncate text-xs text-slate">{subtitle}</div>}
                    </div>
                  </div>
                  <span dir="ltr" class="shrink-0 font-mono text-xs text-muted">{p.company_code}</span>
                </a>
              );
            })
          )}
        </div>

        <div class="mt-3 flex items-center justify-between border-t border-black/[0.06] pt-3 text-xs">
          <span dir="ltr" class="font-mono text-[10px] text-muted">↑↓ · Enter · Esc</span>
          <a href={catalogSearchHref} class="font-medium text-accent-deep hover:underline">
            {labels.searchAllLink} <span aria-hidden="true" class="inline-block rtl:rotate-180">→</span>
          </a>
        </div>
      </div>
    </div>
  );
}
