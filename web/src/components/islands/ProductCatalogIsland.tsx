import { useEffect, useState } from 'preact/hooks';
import type { AllDictionaries, ProductSummary } from '../../lib/api';
import { pickCoverImage } from '../../lib/media';
import { localeHref, type Lang } from '../../i18n';

interface Labels {
  allProducts: string;
  filterSeriesLabel: string;
  category: string;
  style: string;
  material: string;
  finish: string;
  searchPlaceholder: string;
  searchSubmit: string;
  clearFilters: string;
  sizeRangeLabel: string;
  sizeMinPlaceholder: string;
  sizeMaxPlaceholder: string;
  sortLabel: string;
  sortNewest: string;
  sortCode: string;
  showing: string;
  noResultsTitle: string;
  noResultsHint: string;
  prevPage: string;
  nextPage: string;
  viewDetails: string;
  loadError: string;
  retry: string;
}

interface Props {
  lang: Lang;
  initialProducts: ProductSummary[];
  initialTotal: number;
  initialDictionaries: AllDictionaries;
  labels: Labels;
}

export default function ProductCatalogIsland({
  lang,
  initialProducts,
  initialTotal,
  initialDictionaries,
  labels,
}: Props) {
  const [products, setProducts] = useState<ProductSummary[]>(initialProducts);
  const [total, setTotal] = useState(initialTotal);
  const [dicts, setDicts] = useState<AllDictionaries>(initialDictionaries);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [series, setSeries] = useState('');
  const [category, setCategory] = useState('');
  const [style, setStyle] = useState('');
  const [material, setMaterial] = useState('');
  const [finish, setFinish] = useState('');
  const [installMethod, setInstallMethod] = useState('');
  const [minSize, setMinSize] = useState('');
  const [maxSize, setMaxSize] = useState('');
  const [q, setQ] = useState('');
  const [qInput, setQInput] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('series')) setSeries(sp.get('series') || '');
    if (sp.get('category')) setCategory(sp.get('category') || '');
    if (sp.get('style')) setStyle(sp.get('style') || '');
    if (sp.get('material')) setMaterial(sp.get('material') || '');
    if (sp.get('finish')) setFinish(sp.get('finish') || '');
    if (sp.get('install_method')) setInstallMethod(sp.get('install_method') || '');
    if (sp.get('q')) {
      setQ(sp.get('q') || '');
      setQInput(sp.get('q') || '');
    }

    // Refresh dictionaries client-side if static build had no API origin
    if (
      initialDictionaries.categories.length === 0 &&
      initialDictionaries.series.length === 0
    ) {
      fetch(`/api/klearvoy/public/dictionaries?lang=${encodeURIComponent(lang)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (j?.success && j.data) setDicts(j.data);
        })
        .catch(() => {});
    }
  }, [lang]);

  async function loadProducts(nextPage = page) {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        lang,
        page: String(nextPage),
        size: String(pageSize),
        sort,
      });
      if (series) qs.set('series', series);
      if (category) qs.set('category', category);
      if (style) qs.set('style', style);
      if (material) qs.set('material', material);
      if (finish) qs.set('finish', finish);
      if (installMethod) qs.set('install_method', installMethod);
      if (minSize) qs.set('min_size', minSize);
      if (maxSize) qs.set('max_size', maxSize);
      if (q) qs.set('q', q);

      const res = await fetch(`/api/klearvoy/public/products?${qs.toString()}`);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const json = await res.json();
      if (json?.success && json.data) {
        setProducts(json.data.items || []);
        setTotal(json.data.total || 0);
      }
    } catch {
      setError(labels.loadError);
    } finally {
      setLoading(false);
    }
  }

  const hasFilters = Boolean(
    series || category || style || material || finish || installMethod || minSize || maxSize || q,
  );

  useEffect(() => {
    // Only auto-refetch when filters change or initial static build was empty
    if (hasFilters || sort !== 'newest' || page > 1 || initialProducts.length === 0) {
      loadProducts(page);
    }
  }, [series, category, style, material, finish, installMethod, minSize, maxSize, q, sort, page]);

  function resetFilters() {
    setSeries('');
    setCategory('');
    setStyle('');
    setMaterial('');
    setFinish('');
    setInstallMethod('');
    setMinSize('');
    setMaxSize('');
    setQ('');
    setQInput('');
    setPage(1);
    window.history.replaceState({}, '', window.location.pathname);
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div>
      <div class="mb-8 rounded-2xl border border-border bg-white p-5 shadow-sm">
        <div class="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <form
            class="flex flex-1 gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setQ(qInput.trim().slice(0, 200));
              setPage(1);
            }}
          >
            <input
              type="search"
              value={qInput}
              onInput={(e) => setQInput((e.target as HTMLInputElement).value)}
              placeholder={labels.searchPlaceholder}
              maxLength={200}
              class="w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-ink"
            />
            <button type="submit" class="btn-primary whitespace-nowrap">
              {labels.searchSubmit}
            </button>
          </form>

          <div class="flex flex-wrap items-center gap-3">
            <label class="flex items-center gap-2 text-xs text-slate">
              <span>{labels.sortLabel}</span>
              <select
                value={sort}
                onChange={(e) => {
                  setSort((e.target as HTMLSelectElement).value);
                  setPage(1);
                }}
                class="rounded-xl border border-border bg-surface px-3 py-2 text-xs text-ink"
              >
                <option value="newest">{labels.sortNewest}</option>
                <option value="code">{labels.sortCode}</option>
              </select>
            </label>
            {hasFilters && (
              <button type="button" onClick={resetFilters} class="chip">
                {labels.clearFilters}
              </button>
            )}
          </div>
        </div>

        <div class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <select
            value={series}
            aria-label={labels.filterSeriesLabel}
            onChange={(e) => {
              setSeries((e.target as HTMLSelectElement).value);
              setPage(1);
            }}
            class="rounded-xl border border-border bg-surface px-3 py-2 text-xs text-ink"
          >
            <option value="">{labels.filterSeriesLabel}</option>
            {dicts.series.map((s) => (
              <option key={s.id} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            value={category}
            aria-label={labels.category}
            onChange={(e) => {
              setCategory((e.target as HTMLSelectElement).value);
              setPage(1);
            }}
            class="rounded-xl border border-border bg-surface px-3 py-2 text-xs text-ink"
          >
            <option value="">{labels.category}</option>
            {dicts.categories.map((d) => (
              <option key={d.id} value={d.code}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            value={style}
            aria-label={labels.style}
            onChange={(e) => {
              setStyle((e.target as HTMLSelectElement).value);
              setPage(1);
            }}
            class="rounded-xl border border-border bg-surface px-3 py-2 text-xs text-ink"
          >
            <option value="">{labels.style}</option>
            {dicts.styles.map((d) => (
              <option key={d.id} value={d.code}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            value={material}
            aria-label={labels.material}
            onChange={(e) => {
              setMaterial((e.target as HTMLSelectElement).value);
              setPage(1);
            }}
            class="rounded-xl border border-border bg-surface px-3 py-2 text-xs text-ink"
          >
            <option value="">{labels.material}</option>
            {dicts.materials.map((d) => (
              <option key={d.id} value={d.code}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            value={finish}
            aria-label={labels.finish}
            onChange={(e) => {
              setFinish((e.target as HTMLSelectElement).value);
              setPage(1);
            }}
            class="rounded-xl border border-border bg-surface px-3 py-2 text-xs text-ink"
          >
            <option value="">{labels.finish}</option>
            {dicts.finishes.map((d) => (
              <option key={d.id} value={d.code}>
                {d.name}
              </option>
            ))}
          </select>

          <div class="flex items-center gap-1">
            <input
              type="number"
              min="0"
              value={minSize}
              placeholder={labels.sizeMinPlaceholder}
              aria-label={labels.sizeRangeLabel}
              onChange={(e) => {
                setMinSize((e.target as HTMLInputElement).value);
                setPage(1);
              }}
              class="w-full rounded-xl border border-border bg-surface px-2 py-2 text-xs text-ink"
            />
            <span class="text-xs text-muted">-</span>
            <input
              type="number"
              min="0"
              value={maxSize}
              placeholder={labels.sizeMaxPlaceholder}
              onChange={(e) => {
                setMaxSize((e.target as HTMLInputElement).value);
                setPage(1);
              }}
              class="w-full rounded-xl border border-border bg-surface px-2 py-2 text-xs text-ink"
            />
          </div>
        </div>
      </div>

      <div class="mb-4 flex items-center justify-between text-sm text-slate">
        <span>
          {labels.showing
            .replace('{{shown}}', String(products.length))
            .replace('{{total}}', String(total))}
        </span>
        {loading && <span class="text-xs text-accent-deep">Loading...</span>}
      </div>

      {error && (
        <div class="mb-6 rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <p class="text-sm text-red-700">{error}</p>
          <button type="button" onClick={() => loadProducts(page)} class="btn-secondary mt-3">
            {labels.retry}
          </button>
        </div>
      )}

      {!error && products.length === 0 && !loading && (
        <div class="rounded-2xl border border-border bg-white p-12 text-center">
          <h2 class="text-lg font-semibold text-ink">{labels.noResultsTitle}</h2>
          <p class="mt-2 text-sm text-slate">{labels.noResultsHint}</p>
          {hasFilters && (
            <button type="button" onClick={resetFilters} class="btn-secondary mt-4">
              {labels.clearFilters}
            </button>
          )}
        </div>
      )}

      <div class="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {products.map((product) => (
          <a
            key={product.id}
            href={localeHref(lang, `/products/${encodeURIComponent(product.id)}`)}
            class="card group flex h-full flex-col overflow-hidden"
          >
            <div class="relative aspect-[4/3] overflow-hidden bg-surface">
              <img
                src={pickCoverImage(product.images)}
                alt={product.name}
                loading="lazy"
                class="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
              {product.category?.name && (
                <span class="absolute start-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-medium text-ink shadow-sm">
                  {product.category.name}
                </span>
              )}
            </div>
            <div class="flex flex-1 flex-col p-5">
              <p class="font-mono text-caption text-muted">{product.company_code}</p>
              <h3 class="mt-1 line-clamp-2 font-display text-base font-semibold text-ink group-hover:text-accent-deep">
                {product.name}
              </h3>
              {product.series?.name && (
                <p class="mt-1.5 text-caption text-slate">{product.series.name}</p>
              )}
              <div class="mt-auto pt-4 text-xs font-semibold text-accent-deep">
                {labels.viewDetails} →
              </div>
            </div>
          </a>
        ))}
      </div>

      {totalPages > 1 && (
        <div class="mt-10 flex items-center justify-center gap-4">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            class="btn-secondary"
          >
            {labels.prevPage}
          </button>
          <span class="text-sm text-slate">
            {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            class="btn-secondary"
          >
            {labels.nextPage}
          </button>
        </div>
      )}
    </div>
  );
}
