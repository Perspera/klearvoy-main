import { useEffect, useState } from 'preact/hooks';
import type { AllDictionaries, ProductSummary } from '../../lib/api';
import { pickCoverImage } from '../../lib/media';
import { localeHref, type Lang } from '../../i18n';

interface Labels {
  allProducts: string;
  moreFilters: string;
  filterSeriesLabel: string;
  category: string;
  style: string;
  material: string;
  finish: string;
  installMethod: string;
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

function toggleCode(arr: string[], code: string): string[] {
  return arr.includes(code) ? arr.filter((x) => x !== code) : [...arr, code];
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
  const [moreOpen, setMoreOpen] = useState(false);

  const [category, setCategory] = useState('');
  const [series, setSeries] = useState('');
  const [style, setStyle] = useState('');
  const [materials, setMaterials] = useState<string[]>([]);
  const [finishes, setFinishes] = useState<string[]>([]);
  const [installMethods, setInstallMethods] = useState<string[]>([]);
  const [minSize, setMinSize] = useState('');
  const [maxSize, setMaxSize] = useState('');
  const [q, setQ] = useState('');
  const [qInput, setQInput] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const [initialized, setInitialized] = useState(false);
  const pageSize = 12;

  const secondaryCount =
    (series ? 1 : 0) +
    (style ? 1 : 0) +
    materials.length +
    finishes.length +
    installMethods.length +
    (minSize || maxSize ? 1 : 0);

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const cat = sp.get('category') || '';
    const ser = sp.get('series') || '';
    const sty = sp.get('style') || '';
    const mat = (sp.get('material') || '').split(',').filter(Boolean);
    const fin = (sp.get('finish') || '').split(',').filter(Boolean);
    const ins = (sp.get('install_method') || '').split(',').filter(Boolean);
    const mn = sp.get('sizeMin') || sp.get('min_size') || '';
    const mx = sp.get('sizeMax') || sp.get('max_size') || '';
    const kw = sp.get('q') || '';
    const st = sp.get('sort') || 'newest';
    setCategory(cat);
    setSeries(ser);
    setStyle(sty);
    setMaterials(mat);
    setFinishes(fin);
    setInstallMethods(ins);
    setMinSize(mn);
    setMaxSize(mx);
    setQ(kw);
    setQInput(kw);
    setSort(st);
    if (ser || sty || mat.length || fin.length || ins.length || mn || mx) {
      setMoreOpen(true);
    }
    setInitialized(true);

    if (initialDictionaries.categories.length === 0 && initialDictionaries.series.length === 0) {
      fetch(`/api/klearvoy/public/dictionaries?lang=${encodeURIComponent(lang)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (j?.success && j.data) setDicts(j.data);
        })
        .catch(() => {});
    }
  }, [lang]);

  function syncUrl() {
    const sp = new URLSearchParams();
    if (category) sp.set('category', category);
    if (series) sp.set('series', series);
    if (style) sp.set('style', style);
    if (materials.length) sp.set('material', materials.join(','));
    if (finishes.length) sp.set('finish', finishes.join(','));
    if (installMethods.length) sp.set('install_method', installMethods.join(','));
    if (minSize) sp.set('sizeMin', minSize);
    if (maxSize) sp.set('sizeMax', maxSize);
    if (q) sp.set('q', q);
    if (sort !== 'newest') sp.set('sort', sort);
    if (page > 1) sp.set('page', String(page));
    const qs = sp.toString();
    window.history.replaceState({}, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
  }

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
      if (category) qs.set('category', category);
      if (series) qs.set('series', series);
      if (style) qs.set('style', style);
      if (materials.length) qs.set('material', materials[0]!);
      if (finishes.length) qs.set('finish', finishes[0]!);
      if (installMethods.length) qs.set('install_method', installMethods[0]!);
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

  const hasFilters = Boolean(category || secondaryCount > 0 || q);

  useEffect(() => {
    if (!initialized) return;
    syncUrl();
    if (hasFilters || sort !== 'newest' || page > 1 || initialProducts.length === 0) {
      loadProducts(page);
    } else {
      setProducts(initialProducts);
      setTotal(initialTotal);
    }
  }, [initialized, category, series, style, materials, finishes, installMethods, minSize, maxSize, q, sort, page]);

  function resetAll() {
    setCategory('');
    setSeries('');
    setStyle('');
    setMaterials([]);
    setFinishes([]);
    setInstallMethods([]);
    setMinSize('');
    setMaxSize('');
    setQ('');
    setQInput('');
    setSort('newest');
    setPage(1);
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div>
      {/* Sticky 1-row filter bar matching original klearvoy-web */}
      <section class="sticky top-20 z-20 border-b border-[var(--border-soft)] bg-surface py-3">
        <div class="mx-auto flex max-w-7xl flex-col gap-3 px-6 lg:flex-row lg:items-center lg:px-8">
          <div class="flex min-w-0 flex-1 items-center gap-2">
            {dicts.categories.length > 0 && (
              <div class="-mx-6 flex min-w-0 flex-1 flex-nowrap items-center gap-2 overflow-x-auto px-6 lg:mx-0 lg:px-0">
                <span class="me-1 shrink-0 text-caption font-medium uppercase tracking-[0.2em] text-zinc-500">
                  {labels.category}
                </span>
                <button
                  type="button"
                  onClick={() => { setCategory(''); setPage(1); }}
                  aria-pressed={!category}
                  class={`chip ${!category ? 'chip-on' : ''}`}
                >
                  {labels.allProducts}
                </button>
                {dicts.categories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => { setCategory(c.code); setPage(1); }}
                    aria-pressed={category === c.code}
                    class={`chip ${category === c.code ? 'chip-on' : ''}`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-expanded={moreOpen}
              class="chip shrink-0"
            >
              <span>{labels.moreFilters}</span>
              {secondaryCount > 0 && (
                <span class="inline-flex min-w-5 items-center justify-center rounded-full bg-ink px-1.5 text-xs font-semibold tabular-nums text-white">
                  {secondaryCount}
                </span>
              )}
              <span aria-hidden="true">{moreOpen ? '▴' : '▾'}</span>
            </button>
          </div>

          <form
            role="search"
            class="flex w-full items-center gap-2 lg:w-auto lg:shrink-0"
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
              class="min-h-11 w-full rounded-full border border-border bg-white px-4 text-sm text-ink sm:w-72"
            />
            <button type="submit" class="btn-primary shrink-0 rounded-full">
              {labels.searchSubmit}
            </button>
          </form>
        </div>
      </section>

      {/* Collapsible More Filters panel */}
      {moreOpen && (
        <section class="border-b border-[var(--border-soft)] bg-surface">
          <div class="mx-auto max-w-7xl space-y-3 px-6 py-4 lg:px-8">
            {dicts.series.length > 0 && (
              <div class="flex flex-wrap items-center gap-2">
                <span class="me-1 text-caption font-medium uppercase tracking-[0.2em] text-zinc-500">
                  {labels.filterSeriesLabel}
                </span>
                <button type="button" onClick={() => { setSeries(''); setPage(1); }} class={`chip ${!series ? 'chip-on' : ''}`}>
                  {labels.allProducts}
                </button>
                {dicts.series.map((s) => (
                  <button key={s.id} type="button" onClick={() => { setSeries(s.slug); setPage(1); }} class={`chip ${series === s.slug ? 'chip-on' : ''}`}>
                    {s.name}
                  </button>
                ))}
              </div>
            )}

            {dicts.styles.length > 0 && (
              <div class="flex flex-wrap items-center gap-2">
                <span class="me-1 text-caption font-medium uppercase tracking-[0.2em] text-zinc-500">
                  {labels.style}
                </span>
                <button type="button" onClick={() => { setStyle(''); setPage(1); }} class={`chip ${!style ? 'chip-on' : ''}`}>
                  {labels.allProducts}
                </button>
                {dicts.styles.map((s) => (
                  <button key={s.id} type="button" onClick={() => { setStyle(s.code); setPage(1); }} class={`chip ${style === s.code ? 'chip-on' : ''}`}>
                    {s.name}
                  </button>
                ))}
              </div>
            )}

            {dicts.materials.length > 0 && (
              <div class="flex flex-wrap items-center gap-2">
                <span class="me-1 text-caption font-medium uppercase tracking-[0.2em] text-zinc-500">
                  {labels.material}
                </span>
                {dicts.materials.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => { setMaterials((prev) => toggleCode(prev, m.code)); setPage(1); }}
                    class={`chip ${materials.includes(m.code) ? 'chip-on' : ''}`}
                  >
                    {m.name}
                  </button>
                ))}
              </div>
            )}

            {dicts.finishes.length > 0 && (
              <div class="flex flex-wrap items-center gap-2">
                <span class="me-1 text-caption font-medium uppercase tracking-[0.2em] text-zinc-500">
                  {labels.finish}
                </span>
                {dicts.finishes.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => { setFinishes((prev) => toggleCode(prev, f.code)); setPage(1); }}
                    class={`chip ${finishes.includes(f.code) ? 'chip-on' : ''}`}
                  >
                    {f.name}
                  </button>
                ))}
              </div>
            )}

            {dicts.install_methods.length > 0 && (
              <div class="flex flex-wrap items-center gap-2">
                <span class="me-1 text-caption font-medium uppercase tracking-[0.2em] text-zinc-500">
                  {labels.installMethod}
                </span>
                {dicts.install_methods.map((im) => (
                  <button
                    key={im.id}
                    type="button"
                    onClick={() => { setInstallMethods((prev) => toggleCode(prev, im.code)); setPage(1); }}
                    class={`chip ${installMethods.includes(im.code) ? 'chip-on' : ''}`}
                  >
                    {im.name}
                  </button>
                ))}
              </div>
            )}

            <div class="flex flex-wrap items-center gap-3 pt-1">
              <span class="text-caption font-medium uppercase tracking-[0.2em] text-zinc-500">
                {labels.sizeRangeLabel}
              </span>
              <input
                type="number"
                min="0"
                value={minSize}
                placeholder={labels.sizeMinPlaceholder}
                onChange={(e) => { setMinSize((e.target as HTMLInputElement).value); setPage(1); }}
                class="w-24 rounded-full border border-border bg-white px-3 py-1.5 text-xs text-ink"
              />
              <span class="text-xs text-muted">–</span>
              <input
                type="number"
                min="0"
                value={maxSize}
                placeholder={labels.sizeMaxPlaceholder}
                onChange={(e) => { setMaxSize((e.target as HTMLInputElement).value); setPage(1); }}
                class="w-24 rounded-full border border-border bg-white px-3 py-1.5 text-xs text-ink"
              />
            </div>
          </div>
        </section>
      )}

      {/* Results body */}
      <div class="mx-auto max-w-7xl px-6 py-10 lg:px-8">
        <div class="mb-6 flex flex-wrap items-center justify-between gap-4 text-sm text-slate">
          <div class="flex items-center gap-3">
            <span>
              {labels.showing
                .replace('{{shown}}', String(products.length))
                .replace('{{total}}', String(total))}
            </span>
            {hasFilters && (
              <button
                type="button"
                onClick={resetAll}
                class="cursor-pointer text-xs font-medium text-ink underline underline-offset-4 hover:text-accent-deep"
              >
                {labels.clearFilters}
              </button>
            )}
            {loading && <span class="text-xs text-accent-deep">Loading...</span>}
          </div>
          <label class="flex items-center gap-2 text-xs text-slate">
            <span>{labels.sortLabel}</span>
            <select
              value={sort}
              onChange={(e) => { setSort((e.target as HTMLSelectElement).value); setPage(1); }}
              class="rounded-full border border-border bg-white px-3 py-1.5 text-xs text-ink"
            >
              <option value="newest">{labels.sortNewest}</option>
              <option value="code">{labels.sortCode}</option>
            </select>
          </label>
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
          <div class="rounded-2xl border border-border bg-surface p-12 text-center">
            <h2 class="text-lg font-semibold text-ink">{labels.noResultsTitle}</h2>
            <p class="mt-2 text-sm text-slate">{labels.noResultsHint}</p>
            {hasFilters && (
              <button type="button" onClick={resetAll} class="btn-secondary mt-4">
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
              <div class="relative aspect-[4/3] overflow-hidden bg-surface p-4">
                <img
                  src={pickCoverImage(product.images)}
                  alt={product.name}
                  loading="lazy"
                  class="h-full w-full object-contain transition-transform duration-300 group-hover:scale-105"
                />
                {product.category?.name && (
                  <span class="absolute start-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-medium text-ink shadow-sm">
                    {product.category.name}
                  </span>
                )}
              </div>
              <div class="flex flex-1 flex-col p-5">
                <p class="font-mono text-caption text-accent">{product.company_code}</p>
                <h3 class="mt-1 line-clamp-2 font-display text-base font-semibold text-ink group-hover:text-accent-deep">
                  {product.name}
                </h3>
                {product.series?.name && (
                  <p class="mt-1.5 text-caption text-muted">{product.series.name}</p>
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
    </div>
  );
}
