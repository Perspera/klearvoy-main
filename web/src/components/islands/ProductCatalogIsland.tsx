import { useEffect, useState } from 'preact/hooks';
import type { AllDictionaries, ProductSummary } from '../../lib/api';
import { resolveImageUrl } from '../../lib/media';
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
  searchTooLong: string;
  clearFilters: string;
  sizeRangeLabel: string;
  sizeMinPlaceholder: string;
  sizeMaxPlaceholder: string;
  sizeApply: string;
  sizeRangeOrder: string;
  sortLabel: string;
  sortNewest: string;
  sortCode: string;
  showing: string;
  loading: string;
  noResultsTitle: string;
  noResultsHint: string;
  emptyTitle: string;
  emptyHint: string;
  contactUs: string;
  prevPage: string;
  nextPage: string;
  viewDetails: string;
  customize: string;
  customSubject: string;
  customizeMessage: string;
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

function pageRange(current: number, total: number): (number | '...')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages: (number | '...')[] = [1];
  if (current > 3) pages.push('...');
  for (let p = Math.max(2, current - 1); p <= Math.min(total - 1, current + 1); p++) {
    pages.push(p);
  }
  if (current < total - 2) pages.push('...');
  pages.push(total);
  return pages;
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
  const [sizeError, setSizeError] = useState('');
  const [searchError, setSearchError] = useState('');

  const [category, setCategory] = useState('');
  const [series, setSeries] = useState('');
  const [style, setStyle] = useState('');
  const [materials, setMaterials] = useState<string[]>([]);
  const [finishes, setFinishes] = useState<string[]>([]);
  const [installMethods, setInstallMethods] = useState<string[]>([]);
  const [minSize, setMinSize] = useState('');
  const [maxSize, setMaxSize] = useState('');
  const [minSizeInput, setMinSizeInput] = useState('');
  const [maxSizeInput, setMaxSizeInput] = useState('');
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

  const hasAnyFilter = Boolean(category || secondaryCount > 0 || q);

  function readFromUrl() {
    const sp = new URLSearchParams(window.location.search);
    const cat = sp.get('category') || '';
    const ser = sp.get('series') || '';
    const sty = sp.get('style') || '';
    const mat = [...sp.getAll('material')].flatMap((s) => s.split(',')).filter(Boolean);
    const fin = [...sp.getAll('finish')].flatMap((s) => s.split(',')).filter(Boolean);
    const ins = [...sp.getAll('install_method'), ...sp.getAll('install')].flatMap((s) => s.split(',')).filter(Boolean);
    const mn = sp.get('sizeMin') || sp.get('min_size') || '';
    const mx = sp.get('sizeMax') || sp.get('max_size') || '';
    const kw = sp.get('search') || sp.get('q') || '';
    const st = sp.get('sort') || 'newest';
    const pg = Math.max(1, parseInt(sp.get('page') || '1', 10) || 1);
    setCategory(cat);
    setSeries(ser);
    setStyle(sty);
    setMaterials([...new Set(mat)]);
    setFinishes([...new Set(fin)]);
    setInstallMethods([...new Set(ins)]);
    setMinSize(mn);
    setMaxSize(mx);
    setMinSizeInput(mn);
    setMaxSizeInput(mx);
    setQ(kw);
    setQInput(kw);
    setSort(st);
    setPage(pg);
    if (ser || sty || mat.length || fin.length || ins.length || mn || mx) setMoreOpen(true);
  }

  useEffect(() => {
    readFromUrl();
    setInitialized(true);
    // Always fetch live dictionaries so admin edits appear immediately without rebuilding
    fetch(`/api/klearvoy/public/dictionaries?lang=${encodeURIComponent(lang)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.success && j.data) setDicts(j.data);
      })
      .catch(() => {});

    const onPop = () => readFromUrl();
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [lang]);

  function buildUrl(nextPage = page) {
    const sp = new URLSearchParams();
    if (category) sp.set('category', category);
    if (series) sp.set('series', series);
    if (style) sp.set('style', style);
    if (materials.length) sp.set('material', materials.join(','));
    if (finishes.length) sp.set('finish', finishes.join(','));
    if (installMethods.length) sp.set('install_method', installMethods.join(','));
    if (minSize) sp.set('sizeMin', minSize);
    if (maxSize) sp.set('sizeMax', maxSize);
    if (q) sp.set('search', q);
    if (sort !== 'newest') sp.set('sort', sort);
    if (nextPage > 1) sp.set('page', String(nextPage));
    const qs = sp.toString();
    return qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
  }

  async function loadProducts(nextPage = page) {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ lang, page: String(nextPage), size: String(pageSize) });
      if (category) qs.set('category', category);
      if (series) qs.set('series', series);
      if (style) qs.set('style', style);
      if (materials.length) qs.set('material', materials.join(','));
      if (finishes.length) qs.set('finish', finishes.join(','));
      if (installMethods.length) qs.set('install_method', installMethods.join(','));
      if (minSize) qs.set('min_size', minSize);
      if (maxSize) qs.set('max_size', maxSize);
      if (q) qs.set('q', q);
      if (sort === 'code') qs.set('sort', 'code');
      const res = await fetch(`/api/klearvoy/public/products?${qs.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (!json.success) throw new Error(json.error?.message || 'error');
      setProducts(json.data.items || []);
      setTotal(json.data.total || 0);
    } catch {
      setError(labels.loadError);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!initialized) return;
    const nextUrl = buildUrl(page);
    if (nextUrl !== window.location.pathname + window.location.search) {
      window.history.pushState({}, '', nextUrl);
    }
    // Always fetch live products so admin edits reflect immediately without rebuilding
    loadProducts(page);
  }, [initialized, category, series, style, materials, finishes, installMethods, minSize, maxSize, q, sort, page]);

  function clearAll() {
    setCategory('');
    setSeries('');
    setStyle('');
    setMaterials([]);
    setFinishes([]);
    setInstallMethods([]);
    setMinSize('');
    setMaxSize('');
    setMinSizeInput('');
    setMaxSizeInput('');
    setSizeError('');
    setSearchError('');
    setQ('');
    setQInput('');
    setSort('newest');
    setPage(1);
  }

  function applySearch(e: Event) {
    e.preventDefault();
    const val = qInput.trim();
    if (val.length > 200) {
      setSearchError(labels.searchTooLong);
      return;
    }
    setSearchError('');
    setQ(val);
    setPage(1);
  }

  function applySize() {
    const mn = minSizeInput.trim();
    const mx = maxSizeInput.trim();
    if (mn && mx && Number(mn) > Number(mx)) {
      setSizeError(labels.sizeRangeOrder);
      return;
    }
    setSizeError('');
    setMinSize(mn);
    setMaxSize(mx);
    setPage(1);
  }

  const dictName = (list: { code: string; name: string }[], code: string) =>
    list.find((d) => d.code === code)?.name || code;

  const activeChips: { key: string; label: string; remove: () => void }[] = [];
  if (category) activeChips.push({ key: 'cat', label: `${labels.category}: ${dictName(dicts.categories, category)}`, remove: () => { setCategory(''); setPage(1); } });
  if (series) activeChips.push({ key: 'ser', label: `${labels.filterSeriesLabel}: ${dicts.series.find((s) => s.slug === series)?.name || series}`, remove: () => { setSeries(''); setPage(1); } });
  if (style) activeChips.push({ key: 'sty', label: `${labels.style}: ${dictName(dicts.styles, style)}`, remove: () => { setStyle(''); setPage(1); } });
  for (const m of materials) activeChips.push({ key: `mat-${m}`, label: `${labels.material}: ${dictName(dicts.materials, m)}`, remove: () => { setMaterials((prev) => prev.filter((x) => x !== m)); setPage(1); } });
  for (const f of finishes) activeChips.push({ key: `fin-${f}`, label: `${labels.finish}: ${dictName(dicts.finishes, f)}`, remove: () => { setFinishes((prev) => prev.filter((x) => x !== f)); setPage(1); } });
  for (const ins of installMethods) activeChips.push({ key: `ins-${ins}`, label: `${labels.installMethod}: ${dictName(dicts.install_methods, ins)}`, remove: () => { setInstallMethods((prev) => prev.filter((x) => x !== ins)); setPage(1); } });
  if (minSize || maxSize) activeChips.push({ key: 'size', label: `${labels.sizeRangeLabel}: ${minSize || '0'}–${maxSize || '∞'} mm`, remove: () => { setMinSize(''); setMaxSize(''); setMinSizeInput(''); setMaxSizeInput(''); setSizeError(''); setPage(1); } });
  if (q) activeChips.push({ key: 'q', label: `"${q}"`, remove: () => { setQ(''); setQInput(''); setPage(1); } });

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const pages = pageRange(page, totalPages);

  return (
    <div class="mx-auto max-w-7xl px-6 py-10 lg:px-8">
      {/* Primary Category Chips + Search + Sort + More Filters */}
      <div class="mb-6 flex flex-col gap-4 border-b border-[var(--border-soft)] pb-5">
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => { setCategory(''); setPage(1); }}
            class={`min-h-10 cursor-pointer rounded-full px-4 text-sm font-medium transition-colors ${
              !category ? 'bg-accent text-white' : 'bg-surface text-slate hover:bg-accent-soft hover:text-accent-deep'
            }`}
          >
            {labels.allProducts}
          </button>
          {dicts.categories.map((cat) => (
            <button
              key={cat.code}
              type="button"
              onClick={() => { setCategory(category === cat.code ? '' : cat.code); setPage(1); }}
              class={`min-h-10 cursor-pointer rounded-full px-4 text-sm font-medium transition-colors ${
                category === cat.code ? 'bg-accent text-white' : 'bg-surface text-slate hover:bg-accent-soft hover:text-accent-deep'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3">
          <form onSubmit={applySearch} class="flex min-w-0 flex-1 max-w-md flex-col gap-1">
            <div class="flex items-center gap-2">
              <input
                type="search"
                value={qInput}
                onInput={(e) => setQInput((e.target as HTMLInputElement).value)}
                placeholder={labels.searchPlaceholder}
                class="min-h-10 w-full rounded-full border border-border bg-white px-4 text-sm text-ink focus:border-accent focus:outline-none"
              />
              <button type="submit" class="btn-primary min-h-10 rounded-full px-5 text-xs shrink-0">
                {labels.searchSubmit}
              </button>
            </div>
            {searchError && <p role="alert" class="text-xs text-[var(--danger)]">{searchError}</p>}
          </form>

          <div class="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-expanded={moreOpen}
              class="btn-secondary min-h-10 rounded-full px-4 text-xs cursor-pointer"
            >
              {labels.moreFilters}
              {secondaryCount > 0 && (
                <span class="ms-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] text-white">
                  {secondaryCount}
                </span>
              )}
            </button>
            <select
              aria-label={labels.sortLabel}
              value={sort}
              onChange={(e) => { setSort((e.target as HTMLSelectElement).value); setPage(1); }}
              class="min-h-10 rounded-full border border-border bg-white px-4 text-xs font-medium text-ink focus:border-accent focus:outline-none"
            >
              <option value="newest">{labels.sortNewest}</option>
              <option value="code">{labels.sortCode}</option>
            </select>
          </div>
        </div>

        {/* Collapsible secondary filter drawer */}
        {moreOpen && (
          <div class="grid grid-cols-1 gap-5 rounded-2xl border border-[var(--border-soft)] bg-surface p-5 md:grid-cols-2 lg:grid-cols-3">
            {dicts.series.length > 0 && (
              <div>
                <p class="mb-2 text-xs font-semibold text-ink">{labels.filterSeriesLabel}</p>
                <div class="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => { setSeries(''); setPage(1); }} class={`cursor-pointer rounded-full px-3 py-1 text-xs ${!series ? 'bg-ink text-white' : 'bg-white text-slate border border-border'}`}>{labels.allProducts}</button>
                  {dicts.series.map((s) => (
                    <button key={s.slug} type="button" onClick={() => { setSeries(series === s.slug ? '' : s.slug); setPage(1); }} class={`cursor-pointer rounded-full px-3 py-1 text-xs ${series === s.slug ? 'bg-ink text-white' : 'bg-white text-slate border border-border hover:border-accent'}`}>
                      {s.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {dicts.styles.length > 0 && (
              <div>
                <p class="mb-2 text-xs font-semibold text-ink">{labels.style}</p>
                <div class="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => { setStyle(''); setPage(1); }} class={`cursor-pointer rounded-full px-3 py-1 text-xs ${!style ? 'bg-ink text-white' : 'bg-white text-slate border border-border'}`}>{labels.allProducts}</button>
                  {dicts.styles.map((d) => (
                    <button key={d.code} type="button" onClick={() => { setStyle(style === d.code ? '' : d.code); setPage(1); }} class={`cursor-pointer rounded-full px-3 py-1 text-xs ${style === d.code ? 'bg-ink text-white' : 'bg-white text-slate border border-border hover:border-accent'}`}>
                      {d.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {dicts.materials.length > 0 && (
              <div>
                <p class="mb-2 text-xs font-semibold text-ink">{labels.material}</p>
                <div class="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => { setMaterials([]); setPage(1); }} class={`cursor-pointer rounded-full px-3 py-1 text-xs ${!materials.length ? 'bg-ink text-white' : 'bg-white text-slate border border-border'}`}>{labels.allProducts}</button>
                  {dicts.materials.map((d) => (
                    <button key={d.code} type="button" onClick={() => { setMaterials(toggleCode(materials, d.code)); setPage(1); }} class={`cursor-pointer rounded-full px-3 py-1 text-xs ${materials.includes(d.code) ? 'bg-ink text-white' : 'bg-white text-slate border border-border hover:border-accent'}`}>
                      {d.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {dicts.finishes.length > 0 && (
              <div>
                <p class="mb-2 text-xs font-semibold text-ink">{labels.finish}</p>
                <div class="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => { setFinishes([]); setPage(1); }} class={`cursor-pointer rounded-full px-3 py-1 text-xs ${!finishes.length ? 'bg-ink text-white' : 'bg-white text-slate border border-border'}`}>{labels.allProducts}</button>
                  {dicts.finishes.map((d) => (
                    <button key={d.code} type="button" onClick={() => { setFinishes(toggleCode(finishes, d.code)); setPage(1); }} class={`cursor-pointer rounded-full px-3 py-1 text-xs ${finishes.includes(d.code) ? 'bg-ink text-white' : 'bg-white text-slate border border-border hover:border-accent'}`}>
                      {d.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {dicts.install_methods.length > 0 && (
              <div>
                <p class="mb-2 text-xs font-semibold text-ink">{labels.installMethod}</p>
                <div class="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => { setInstallMethods([]); setPage(1); }} class={`cursor-pointer rounded-full px-3 py-1 text-xs ${!installMethods.length ? 'bg-ink text-white' : 'bg-white text-slate border border-border'}`}>{labels.allProducts}</button>
                  {dicts.install_methods.map((d) => (
                    <button key={d.code} type="button" onClick={() => { setInstallMethods(toggleCode(installMethods, d.code)); setPage(1); }} class={`cursor-pointer rounded-full px-3 py-1 text-xs ${installMethods.includes(d.code) ? 'bg-ink text-white' : 'bg-white text-slate border border-border hover:border-accent'}`}>
                      {d.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div>
              <p class="mb-2 text-xs font-semibold text-ink">{labels.sizeRangeLabel}</p>
              <div class="flex items-center gap-2">
                <input type="number" min="0" value={minSizeInput} onInput={(e) => setMinSizeInput((e.target as HTMLInputElement).value)} placeholder={labels.sizeMinPlaceholder} class="min-h-9 w-24 rounded-lg border border-border bg-white px-2.5 text-xs" />
                <span class="text-muted">–</span>
                <input type="number" min="0" value={maxSizeInput} onInput={(e) => setMaxSizeInput((e.target as HTMLInputElement).value)} placeholder={labels.sizeMaxPlaceholder} class="min-h-9 w-24 rounded-lg border border-border bg-white px-2.5 text-xs" />
                <button type="button" onClick={applySize} class="btn-primary min-h-9 rounded-lg px-3 text-xs cursor-pointer">{labels.sizeApply}</button>
              </div>
              {sizeError && <p role="alert" class="mt-1.5 text-xs text-[var(--danger)]">{sizeError}</p>}
            </div>
          </div>
        )}

        {/* Active removable filter chips + count */}
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <div class="flex flex-wrap items-center gap-2">
            <span>{loading ? labels.loading : labels.showing.replace('{{count}}', String(total)).replace('{{shown}}', String(products.length)).replace('{{total}}', String(total))}</span>
            {activeChips.map((ch) => (
              <button key={ch.key} type="button" onClick={ch.remove} class="inline-flex cursor-pointer items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent-deep hover:bg-accent hover:text-white">
                <span>{ch.label}</span>
                <span aria-hidden="true">×</span>
              </button>
            ))}
          </div>
          {hasAnyFilter && (
            <button type="button" onClick={clearAll} class="cursor-pointer font-semibold text-accent-deep hover:underline">
              {labels.clearFilters}
            </button>
          )}
        </div>
      </div>

      {/* Results / Errors / Empty States */}
      {error ? (
        <div class="rounded-2xl border border-red-200 bg-red-50 p-10 text-center">
          <p class="text-sm font-medium text-red-700">{error}</p>
          <div class="mt-4 flex justify-center gap-3">
            <button type="button" onClick={() => loadProducts(page)} class="btn-secondary min-h-10 rounded-full px-5 text-xs cursor-pointer">{labels.retry}</button>
            <a href={localeHref(lang, '/contact')} class="btn-primary min-h-10 rounded-full px-5 text-xs">{labels.contactUs}</a>
          </div>
        </div>
      ) : products.length === 0 && !loading ? (
        <div class="rounded-2xl border border-border bg-surface p-12 text-center">
          <h2 class="text-h3 text-ink">{hasAnyFilter ? labels.noResultsTitle : labels.emptyTitle}</h2>
          <p class="mt-2 text-sm text-slate">{hasAnyFilter ? labels.noResultsHint : labels.emptyHint}</p>
          <div class="mt-5 flex justify-center gap-3">
            {hasAnyFilter ? (
              <button type="button" onClick={clearAll} class="btn-primary min-h-10 rounded-full px-5 text-xs cursor-pointer">{labels.clearFilters}</button>
            ) : (
              <a href={localeHref(lang, '/contact')} class="btn-primary min-h-10 rounded-full px-5 text-xs">{labels.contactUs}</a>
            )}
          </div>
        </div>
      ) : (
        <div class={`grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 transition-opacity ${loading ? 'opacity-60' : ''}`}>
          {products.map((p) => {
            const hasImgs = Array.isArray(p.images) && p.images.length > 0;
            const imgUrl = hasImgs ? resolveImageUrl(p.images[0]!) : '';
            const extra = hasImgs && p.images.length > 1 ? p.images.length - 1 : 0;
            const href = localeHref(lang, `/products/${encodeURIComponent(p.id)}`);
            const customizeHref = `${localeHref(lang, '/contact')}?type=custom&subject=${encodeURIComponent(
              labels.customSubject,
            )}&message=${encodeURIComponent(
              labels.customizeMessage.replace('{{name}}', p.name).replace('{{code}}', p.company_code),
            )}`;
            const finishesText = p.finishes?.map((f) => f.name).join(', ') || '';
            return (
              <div key={p.id} class="card group flex h-full flex-col overflow-hidden bg-white">
                <a href={href} class="relative block aspect-[4/3] overflow-hidden bg-surface">
                  {hasImgs ? (
                    <img src={imgUrl} alt={p.name} loading="lazy" class="h-full w-full object-contain p-4 transition-transform duration-300 group-hover:scale-105" />
                  ) : (
                    <div class="flex h-full w-full flex-col items-center justify-center px-6 text-center">
                      <span class="font-mono text-sm font-semibold text-accent-deep">{p.company_code}</span>
                      <span class="mt-1 line-clamp-2 text-xs text-muted">{p.name}</span>
                    </div>
                  )}
                  {p.series?.name && (
                    <span class="absolute start-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-medium text-ink shadow-sm">
                      {p.series.name}
                    </span>
                  )}
                  {extra > 0 && (
                    <span class="absolute bottom-3 end-3 rounded-full bg-ink/75 px-2 py-0.5 text-[11px] font-medium tabular-nums text-white">
                      +{extra}
                    </span>
                  )}
                </a>
                <div class="flex flex-1 flex-col p-5">
                  <p class="font-mono text-caption text-muted">{p.company_code}</p>
                  <a href={href} class="mt-1 block">
                    <h3 class="line-clamp-2 font-display text-base font-semibold text-ink group-hover:text-accent-deep">{p.name}</h3>
                  </a>
                  {p.description && <p class="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate">{p.description}</p>}
                  <div class="mt-3 flex flex-wrap gap-1.5 text-[11px] text-slate">
                    {p.materials?.slice(0, 2).map((m) => (
                      <button key={m.code} type="button" onClick={() => { setMaterials([m.code]); setMoreOpen(true); setPage(1); }} class="cursor-pointer rounded-full bg-surface px-2 py-0.5 hover:bg-accent-soft hover:text-accent-deep">
                        {m.name}
                      </button>
                    ))}
                    {p.subtype && <span class="rounded-full bg-surface px-2 py-0.5">{p.subtype}</span>}
                  </div>
                  {finishesText && (
                    <p class="mt-1.5 truncate text-[11px] text-muted" title={finishesText}>
                      {labels.finish}: {finishesText}
                    </p>
                  )}
                  <div class="mt-auto flex items-center justify-between gap-2 pt-4">
                    <a href={href} class="text-xs font-semibold text-accent-deep hover:underline">{labels.viewDetails} →</a>
                    <a href={customizeHref} class="rounded-full border border-border px-3 py-1 text-[11px] font-medium text-ink transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent-deep">
                      {labels.customize}
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Numbered pagination with ellipsis */}
      {totalPages > 1 && (
        <nav aria-label="Pagination" class="mt-10 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            class="btn-secondary min-h-10 rounded-full px-4 text-xs cursor-pointer disabled:opacity-40"
          >
            {labels.prevPage}
          </button>
          {pages.map((it, idx) =>
            it === '...' ? (
              <span key={`e-${idx}`} class="px-2 text-xs text-muted">…</span>
            ) : (
              <button
                key={it}
                type="button"
                aria-current={it === page ? 'page' : undefined}
                onClick={() => setPage(it)}
                class={`min-h-10 min-w-10 cursor-pointer rounded-full px-3 text-xs font-medium transition-colors ${
                  it === page ? 'bg-accent text-white' : 'border border-border bg-white text-ink hover:border-accent'
                }`}
              >
                {it}
              </button>
            ),
          )}
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            class="btn-secondary min-h-10 rounded-full px-4 text-xs cursor-pointer disabled:opacity-40"
          >
            {labels.nextPage}
          </button>
        </nav>
      )}
    </div>
  );
}
