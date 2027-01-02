import { useEffect, useRef, useState } from 'preact/hooks';
import type { AllDictionaries, ProductSummary } from '../../lib/api';
import { cleanDictDisplayName, cleanDictList, resolveImageUrl } from '../../lib/media';
import {
  emitToast,
  formatProductDimensions,
  getCompareItems,
  getSpecBag,
  getUnit,
  productToWorkspaceItem,
  setUnit,
  subscribeWorkspace,
  toggleCompareItem,
  toggleSpecBag,
  type LengthUnit,
} from '../../lib/workspaceStore';
import { localeHref, type Lang } from '../../i18n';
import type { WorkspaceLabels } from '../../i18n/workspace';

interface Labels {
  allProducts: string;
  moreFilters: string;
  filterSeriesLabel: string;
  category: string;
  style: string;
  material: string;
  finish: string;
  installMethod: string;
  code: string;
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
  workspace: WorkspaceLabels;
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
  workspace,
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
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  const [bagIds, setBagIds] = useState<string[]>([]);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [unit, setUnitState] = useState<LengthUnit>('mm');
  const [failedImgs, setFailedImgs] = useState<Record<string, boolean>>({});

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
  const fetchAbortRef = useRef<AbortController | null>(null);
  const fetchSeqRef = useRef(0);
  const fromPopstateRef = useRef(false);
  const isFirstUrlSyncRef = useRef(true);
  const skippedInitialFetchRef = useRef(false);

  const secondaryCount =
    (series ? 1 : 0) +
    (style ? 1 : 0) +
    materials.length +
    finishes.length +
    installMethods.length +
    (minSize || maxSize ? 1 : 0);

  const hasAnyFilter = Boolean(category || secondaryCount > 0 || q);

  useEffect(() => {
    const syncWs = () => {
      setBagIds(getSpecBag().map((x) => x.id));
      setCompareIds(getCompareItems().map((x) => x.id));
      setUnitState(getUnit());
    };
    syncWs();
    return subscribeWorkspace(syncWs);
  }, []);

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
    fetch(`/api/klearvoy/public/dictionaries?lang=${encodeURIComponent(lang)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.success && j.data) setDicts(j.data);
      })
      .catch(() => {});

    const onPop = () => {
      fromPopstateRef.current = true;
      readFromUrl();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      fetchAbortRef.current?.abort();
    };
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
    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;
    const seq = ++fetchSeqRef.current;

    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        lang,
        page: String(nextPage),
        size: String(pageSize),
        include_variants: 'true',
      });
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
      const res = await fetch(`/api/klearvoy/public/products?${qs.toString()}`, {
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (seq !== fetchSeqRef.current) return;
      if (!json.success) throw new Error(json.error?.message || 'error');
      const nextItems = json.data.items || [];
      const nextTotal = json.data.total || 0;
      const nextMaxPage = Math.max(1, Math.ceil(nextTotal / pageSize));
      setProducts(nextItems);
      setTotal(nextTotal);
      setFailedImgs({});
      if (nextPage > nextMaxPage && nextTotal > 0) {
        setPage(nextMaxPage);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || seq !== fetchSeqRef.current) return;
      setError(labels.loadError);
    } finally {
      if (seq === fetchSeqRef.current) setLoading(false);
    }
  }

  useEffect(() => {
    if (!initialized) return;
    const nextUrl = buildUrl(page);
    const currentUrl = window.location.pathname + window.location.search;
    if (fromPopstateRef.current) {
      fromPopstateRef.current = false;
    } else if (isFirstUrlSyncRef.current) {
      isFirstUrlSyncRef.current = false;
      if (nextUrl !== currentUrl) {
        window.history.replaceState({}, '', nextUrl);
      }
      if (!hasAnyFilter && sort === 'newest' && page === 1 && initialProducts.length > 0 && !skippedInitialFetchRef.current) {
        skippedInitialFetchRef.current = true;
        return;
      }
    } else if (nextUrl !== currentUrl) {
      window.history.pushState({}, '', nextUrl);
    }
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

  function onToggleBag(p: ProductSummary) {
    const res = toggleSpecBag(productToWorkspaceItem(p));
    if (res.limit) emitToast(workspace.bagLimitToast);
    else emitToast(res.added ? workspace.bagToastAdded : workspace.bagToastRemoved);
  }

  function onToggleCompare(p: ProductSummary) {
    const res = toggleCompareItem(productToWorkspaceItem(p));
    if (res.status === 'limit') emitToast(workspace.compareLimitToast);
    else if (res.status === 'added') emitToast(workspace.compareToastAdded);
    else emitToast(workspace.compareToastRemoved);
  }

  const dictName = (list: { code: string; name: string }[], code: string) =>
    cleanDictDisplayName(list.find((d) => d.code === code)?.name || code);

  const sizeChipValue = (raw: string) => {
    const n = Number(raw);
    if (!Number.isFinite(n)) return raw;
    return unit === 'in' ? (n / 25.4).toFixed(2) : String(n);
  };

  const activeChips: { key: string; label: string; remove: () => void }[] = [];
  if (category) activeChips.push({ key: 'cat', label: `${labels.category}: ${dictName(dicts.categories, category)}`, remove: () => { setCategory(''); setPage(1); } });
  if (series) activeChips.push({ key: 'ser', label: `${labels.filterSeriesLabel}: ${cleanDictDisplayName(dicts.series.find((s) => s.slug === series)?.name || series)}`, remove: () => { setSeries(''); setPage(1); } });
  if (style) activeChips.push({ key: 'sty', label: `${labels.style}: ${dictName(dicts.styles, style)}`, remove: () => { setStyle(''); setPage(1); } });
  for (const m of materials) activeChips.push({ key: `mat-${m}`, label: `${labels.material}: ${dictName(dicts.materials, m)}`, remove: () => { setMaterials((prev) => prev.filter((x) => x !== m)); setPage(1); } });
  for (const f of finishes) activeChips.push({ key: `fin-${f}`, label: `${labels.finish}: ${dictName(dicts.finishes, f)}`, remove: () => { setFinishes((prev) => prev.filter((x) => x !== f)); setPage(1); } });
  for (const ins of installMethods) activeChips.push({ key: `ins-${ins}`, label: `${labels.installMethod}: ${dictName(dicts.install_methods, ins)}`, remove: () => { setInstallMethods((prev) => prev.filter((x) => x !== ins)); setPage(1); } });
  if (minSize || maxSize) activeChips.push({ key: 'size', label: `${labels.sizeRangeLabel}: ${minSize ? sizeChipValue(minSize) : '0'}–${maxSize ? sizeChipValue(maxSize) : '∞'} ${unit}`, remove: () => { setMinSize(''); setMaxSize(''); setMinSizeInput(''); setMaxSizeInput(''); setSizeError(''); setPage(1); } });
  if (q) activeChips.push({ key: 'q', label: `"${q}"`, remove: () => { setQ(''); setQInput(''); setPage(1); } });

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const pages = pageRange(page, totalPages);

  return (
    <div class="mx-auto max-w-[1200px] px-6 py-10">
      {/* Header Controls: Full-width scrollable category pills + responsive toolbar */}
      <div class="mb-6 flex flex-col gap-4 pb-2">
        <div class="relative -mx-1">
          <div class="no-scrollbar flex w-full items-center gap-2 overflow-x-auto px-1 pb-1.5 pe-10">
            <button
              type="button"
              onClick={() => { setCategory(''); setPage(1); }}
              class={`shrink-0 cursor-pointer rounded-full px-4 py-2 text-[13px] font-medium transition-colors ${
                !category ? 'bg-ink text-white' : 'bg-surface text-ink hover:bg-black/10'
              }`}
            >
              {labels.allProducts}
            </button>
            {dicts.categories.map((cat) => (
              <button
                key={cat.code}
                type="button"
                onClick={() => { setCategory(category === cat.code ? '' : cat.code); setPage(1); }}
                class={`shrink-0 cursor-pointer rounded-full px-4 py-2 text-[13px] font-medium transition-colors ${
                  category === cat.code ? 'bg-ink text-white' : 'bg-surface text-ink hover:bg-black/10'
                }`}
              >
                {cleanDictDisplayName(cat.name)}
              </button>
            ))}
          </div>
          <div
            aria-hidden="true"
            class="pointer-events-none absolute inset-y-0 end-0 w-10 bg-gradient-to-l from-white to-transparent rtl:bg-gradient-to-r"
          />
        </div>

        {/* Search + More Filters + Sort + Unit/View Toolbar */}
        <div class="flex flex-col gap-3 rounded-[18px] bg-surface p-3.5 md:flex-row md:items-center md:justify-between">
          <form onSubmit={applySearch} class="flex w-full min-w-0 flex-col gap-1 md:max-w-md md:flex-1">
            <div class="flex items-center gap-2">
              <input
                id="catalog-search"
                name="search"
                type="search"
                aria-label={labels.searchPlaceholder}
                value={qInput}
                onInput={(e) => setQInput((e.target as HTMLInputElement).value)}
                placeholder={labels.searchPlaceholder}
                class="kv-input min-w-0 flex-1 !py-2 !text-[13px]"
              />
              <button type="submit" class="btn-primary min-h-9 shrink-0 px-4 py-1.5 text-xs">
                {labels.searchSubmit}
              </button>
            </div>
            {searchError && <p role="alert" class="text-xs text-[var(--danger)]">{searchError}</p>}
          </form>

          <div class="flex flex-wrap items-center gap-2 md:justify-end">
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-expanded={moreOpen}
              class="btn-outline min-h-9 bg-white px-3.5 py-1.5 text-xs"
            >
              {labels.moreFilters}
              {secondaryCount > 0 && (
                <span class="ms-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] text-white">
                  {secondaryCount}
                </span>
              )}
            </button>
            <select
              id="catalog-sort"
              name="sort"
              aria-label={labels.sortLabel}
              value={sort}
              onChange={(e) => { setSort((e.target as HTMLSelectElement).value); setPage(1); }}
              class="kv-input !w-auto !py-2 !text-xs font-medium"
            >
              <option value="newest">{labels.sortNewest}</option>
              <option value="code">{labels.sortCode}</option>
            </select>
            <div class="kv-segment" role="group" aria-label={workspace.specDimensions}>
              <button
                type="button"
                aria-pressed={unit === 'mm'}
                class={unit === 'mm' ? 'active' : ''}
                onClick={() => setUnit('mm')}
              >
                {workspace.unitMm}
              </button>
              <button
                type="button"
                aria-pressed={unit === 'in'}
                class={unit === 'in' ? 'active' : ''}
                onClick={() => setUnit('in')}
              >
                {workspace.unitIn}
              </button>
            </div>
            <div class="kv-segment" role="group" aria-label={`${workspace.viewGrid} / ${workspace.viewTable}`}>
              <button
                type="button"
                aria-pressed={viewMode === 'grid'}
                class={viewMode === 'grid' ? 'active' : ''}
                onClick={() => setViewMode('grid')}
              >
                {workspace.viewGrid}
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'table'}
                class={viewMode === 'table' ? 'active' : ''}
                onClick={() => setViewMode('table')}
              >
                {workspace.viewTable}
              </button>
            </div>
          </div>
        </div>

        {/* Collapsible secondary filter drawer */}
        {moreOpen && (
          <div class="grid grid-cols-1 gap-5 rounded-[18px] bg-surface p-5 md:grid-cols-2 lg:grid-cols-3">
            {dicts.series.length > 0 && (
              <div>
                <p class="mb-2 text-xs font-semibold text-ink">{labels.filterSeriesLabel}</p>
                <div class="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => { setSeries(''); setPage(1); }} class={`cursor-pointer rounded-full px-3 py-1 text-xs ${!series ? 'bg-ink text-white' : 'bg-white text-slate border border-black/10'}`}>{workspace.allOption}</button>
                  {dicts.series.map((s) => (
                    <button key={s.slug} type="button" onClick={() => { setSeries(series === s.slug ? '' : s.slug); setPage(1); }} class={`cursor-pointer rounded-full px-3 py-1 text-xs ${series === s.slug ? 'bg-ink text-white' : 'bg-white text-slate border border-black/10 hover:border-accent'}`}>
                      <bdi>{cleanDictDisplayName(s.name)}</bdi>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {dicts.styles.length > 0 && (
              <div>
                <p class="mb-2 text-xs font-semibold text-ink">{labels.style}</p>
                <div class="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => { setStyle(''); setPage(1); }} class={`cursor-pointer rounded-full px-3 py-1 text-xs ${!style ? 'bg-ink text-white' : 'bg-white text-slate border border-black/10'}`}>{workspace.allOption}</button>
                  {dicts.styles.map((d) => (
                    <button key={d.code} type="button" onClick={() => { setStyle(style === d.code ? '' : d.code); setPage(1); }} class={`cursor-pointer rounded-full px-3 py-1 text-xs ${style === d.code ? 'bg-ink text-white' : 'bg-white text-slate border border-black/10 hover:border-accent'}`}>
                      {cleanDictDisplayName(d.name)}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {dicts.materials.length > 0 && (
              <div>
                <p class="mb-2 text-xs font-semibold text-ink">{labels.material}</p>
                <div class="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => { setMaterials([]); setPage(1); }} class={`cursor-pointer rounded-full px-3 py-1 text-xs ${!materials.length ? 'bg-ink text-white' : 'bg-white text-slate border border-black/10'}`}>{workspace.allOption}</button>
                  {dicts.materials.map((d) => (
                    <button key={d.code} type="button" onClick={() => { setMaterials(toggleCode(materials, d.code)); setPage(1); }} class={`cursor-pointer rounded-full px-3 py-1 text-xs ${materials.includes(d.code) ? 'bg-ink text-white' : 'bg-white text-slate border border-black/10 hover:border-accent'}`}>
                      {cleanDictDisplayName(d.name)}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {dicts.finishes.length > 0 && (
              <div>
                <p class="mb-2 text-xs font-semibold text-ink">{labels.finish}</p>
                <div class="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => { setFinishes([]); setPage(1); }} class={`cursor-pointer rounded-full px-3 py-1 text-xs ${!finishes.length ? 'bg-ink text-white' : 'bg-white text-slate border border-black/10'}`}>{workspace.allOption}</button>
                  {dicts.finishes.map((d) => (
                    <button key={d.code} type="button" onClick={() => { setFinishes(toggleCode(finishes, d.code)); setPage(1); }} class={`cursor-pointer rounded-full px-3 py-1 text-xs ${finishes.includes(d.code) ? 'bg-ink text-white' : 'bg-white text-slate border border-black/10 hover:border-accent'}`}>
                      {cleanDictDisplayName(d.name)}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {dicts.install_methods.length > 0 && (
              <div>
                <p class="mb-2 text-xs font-semibold text-ink">{labels.installMethod}</p>
                <div class="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => { setInstallMethods([]); setPage(1); }} class={`cursor-pointer rounded-full px-3 py-1 text-xs ${!installMethods.length ? 'bg-ink text-white' : 'bg-white text-slate border border-black/10'}`}>{workspace.allOption}</button>
                  {dicts.install_methods.map((d) => (
                    <button key={d.code} type="button" onClick={() => { setInstallMethods(toggleCode(installMethods, d.code)); setPage(1); }} class={`cursor-pointer rounded-full px-3 py-1 text-xs ${installMethods.includes(d.code) ? 'bg-ink text-white' : 'bg-white text-slate border border-black/10 hover:border-accent'}`}>
                      {cleanDictDisplayName(d.name)}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div>
              <p class="mb-2 text-xs font-semibold text-ink">{labels.sizeRangeLabel}</p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  applySize();
                }}
                class="flex items-center gap-2"
              >
                <input id="catalog-size-min" name="sizeMin" aria-label={labels.sizeMinPlaceholder} type="number" min="0" value={minSizeInput} onInput={(e) => setMinSizeInput((e.target as HTMLInputElement).value)} placeholder={labels.sizeMinPlaceholder} class="kv-input !w-24 !py-1.5 !text-xs" />
                <span class="text-muted">–</span>
                <input id="catalog-size-max" name="sizeMax" aria-label={labels.sizeMaxPlaceholder} type="number" min="0" value={maxSizeInput} onInput={(e) => setMaxSizeInput((e.target as HTMLInputElement).value)} placeholder={labels.sizeMaxPlaceholder} class="kv-input !w-24 !py-1.5 !text-xs" />
                <button type="submit" class="btn-primary min-h-8 px-3 py-1 text-xs">{labels.sizeApply}</button>
              </form>
              {sizeError && <p role="alert" class="mt-1.5 text-xs text-[var(--danger)]">{sizeError}</p>}
            </div>
          </div>
        )}

        {/* Active removable filter chips + count */}
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate">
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
        <div class="rounded-[24px] border border-red-200 bg-red-50 p-10 text-center">
          <p class="text-sm font-medium text-red-700">{error}</p>
          <div class="mt-4 flex justify-center gap-3">
            <button type="button" onClick={() => loadProducts(page)} class="btn-outline px-5 py-2 text-xs">{labels.retry}</button>
            <a href={localeHref(lang, '/contact')} class="btn-primary px-5 py-2 text-xs">{labels.contactUs}</a>
          </div>
        </div>
      ) : products.length === 0 && !loading ? (
        <div class="rounded-[24px] bg-surface p-14 text-center">
          <h2 class="text-h3 text-ink">{hasAnyFilter ? labels.noResultsTitle : labels.emptyTitle}</h2>
          <p class="mt-2 text-sm text-slate">{hasAnyFilter ? labels.noResultsHint : labels.emptyHint}</p>
          <div class="mt-5 flex justify-center gap-3">
            {hasAnyFilter ? (
              <button type="button" onClick={clearAll} class="btn-primary px-5 py-2 text-xs">{labels.clearFilters}</button>
            ) : (
              <a href={localeHref(lang, '/contact')} class="btn-primary px-5 py-2 text-xs">{labels.contactUs}</a>
            )}
          </div>
        </div>
      ) : viewMode === 'grid' ? (
        <div class={`grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 transition-opacity ${loading ? 'opacity-60' : ''}`}>
          {products.map((p) => {
            const rawImgs = Array.isArray(p.images) ? p.images : [];
            const coverImg = rawImgs.find((im) => im?.is_cover && im?.url) ?? rawImgs.find((im) => im?.url);
            const hasImgs = Boolean(coverImg);
            const imgUrl = coverImg ? resolveImageUrl(coverImg) : '';
            const extra = rawImgs.length > 1 ? rawImgs.length - 1 : 0;
            const href = localeHref(lang, `/products/${encodeURIComponent(p.id)}`);
            const customizeHref = `${localeHref(lang, '/contact')}?type=custom&subject=${encodeURIComponent(
              labels.customSubject,
            )}&message=${encodeURIComponent(
              labels.customizeMessage.replace('{{name}}', p.name).replace('{{code}}', p.company_code),
            )}`;
            const finishesText = cleanDictList(p.finishes);
            const wsItem = productToWorkspaceItem(p);
            const dimText = formatProductDimensions(wsItem, unit);
            const inBag = bagIds.includes(p.id);
            const inCmp = compareIds.includes(p.id);
            const imgBroken = Boolean(failedImgs[p.id]);

            return (
              <div key={p.id} class="kv-card group flex h-full flex-col overflow-hidden bg-white">
                <a href={href} class="relative block aspect-[4/3] overflow-hidden bg-surface">
                  {hasImgs && !imgBroken ? (
                    <img
                      src={imgUrl}
                      alt={p.name}
                      loading="lazy"
                      onError={() => setFailedImgs((prev) => ({ ...prev, [p.id]: true }))}
                      class="h-full w-full object-contain p-4 transition-transform duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <div class="flex h-full w-full flex-col items-center justify-center px-6 text-center">
                      <span dir="ltr" class="font-mono text-sm font-semibold text-accent-deep">{p.company_code}</span>
                      <span class="mt-1 line-clamp-2 text-xs text-muted">{p.name}</span>
                    </div>
                  )}
                  {p.series?.name && (
                    <span class="absolute start-3 top-3 rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-medium text-accent-deep backdrop-blur-sm">
                      {p.series.name}
                    </span>
                  )}
                  {extra > 0 && (
                    <span class="absolute bottom-3 end-3 rounded-full bg-ink/75 px-2 py-0.5 text-[11px] font-medium tabular-nums text-white">
                      +{extra}
                    </span>
                  )}
                </a>

                <div class="flex flex-1 flex-col p-6">
                  <div class="mb-1 flex items-center justify-between gap-2 text-xs text-slate">
                    <span dir="ltr" class="font-mono">{p.company_code}</span>
                    {p.category?.name && <span class="truncate">{cleanDictDisplayName(p.category.name)}</span>}
                  </div>
                  <a href={href} class="block">
                    <h3 class="line-clamp-2 text-[17px] font-semibold text-ink group-hover:text-accent-deep">{p.name}</h3>
                  </a>
                  {p.description && <p class="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-slate">{p.description}</p>}
                  <div class="mt-3 flex flex-wrap gap-1.5 text-[11px] text-slate">
                    {p.materials?.slice(0, 2).map((m) => (
                      <button key={m.code} type="button" onClick={() => { setMaterials([m.code]); setMoreOpen(true); setPage(1); }} class="cursor-pointer rounded-full bg-surface px-2.5 py-0.5 hover:bg-accent-soft hover:text-accent-deep">
                        {cleanDictDisplayName(m.name)}
                      </button>
                    ))}
                    {p.subtype && <span class="rounded-full bg-surface px-2.5 py-0.5">{p.subtype}</span>}
                  </div>
                  {(finishesText || dimText) && (
                    <p class="mt-2 truncate text-[12px] text-muted" title={[finishesText, dimText].filter(Boolean).join(' · ')}>
                      {[finishesText, dimText].filter(Boolean).join(' · ')}
                    </p>
                  )}

                  <div class="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-4">
                    <div class="flex items-center gap-3">
                      <a href={href} class="inline-flex items-center gap-1 text-[13px] font-medium text-accent-deep hover:underline">
                        <span>{labels.viewDetails}</span>
                        <svg class="h-3.5 w-3.5 shrink-0 rtl:rotate-180" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" /></svg>
                      </a>
                      <a href={customizeHref} class="text-[12px] text-slate hover:text-ink">{labels.customize}</a>
                    </div>
                    <div class="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onToggleCompare(p)}
                        class={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          inCmp ? 'border-accent bg-accent-soft text-accent-deep' : 'border-black/15 text-slate hover:text-ink'
                        }`}
                      >
                        {inCmp ? workspace.compared : workspace.compare}
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleBag(p)}
                        class={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          inBag ? 'bg-accent text-white' : 'bg-ink text-white hover:bg-ink-soft'
                        }`}
                      >
                        {inBag ? workspace.inBag : workspace.addToBag}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div class={`overflow-x-auto rounded-[20px] border border-black/10 transition-opacity ${loading ? 'opacity-60' : ''}`}>
          <table class="w-full border-collapse text-start text-[13px]">
            <thead class="bg-surface text-slate">
              <tr>
                <th class="px-4 py-3.5 text-start font-medium">{labels.code}</th>
                <th class="px-4 py-3.5 text-start font-medium">{workspace.productName}</th>
                <th class="px-4 py-3.5 text-start font-medium">{labels.category}</th>
                <th class="px-4 py-3.5 text-start font-medium">{labels.material} / {labels.finish}</th>
                <th class="px-4 py-3.5 text-start font-medium">{workspace.specDimensions} ({unit})</th>
                <th class="px-4 py-3.5 text-end font-medium">{workspace.specAction}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-black/[0.06] bg-white">
              {products.map((p) => {
                const wsItem = productToWorkspaceItem(p);
                const dimText = formatProductDimensions(wsItem, unit) || '-';
                const inBag = bagIds.includes(p.id);
                const inCmp = compareIds.includes(p.id);
                return (
                  <tr key={p.id} class="hover:bg-surface/50">
                    <td dir="ltr" class="px-4 py-3.5 font-mono text-xs text-slate whitespace-nowrap">{p.company_code}</td>
                    <td class="px-4 py-3.5 font-semibold text-ink">
                      <a href={localeHref(lang, `/products/${encodeURIComponent(p.id)}`)} class="hover:text-accent-deep">
                        {p.name}
                      </a>
                    </td>
                    <td class="px-4 py-3.5 text-slate whitespace-nowrap">{cleanDictDisplayName(p.category?.name) || '-'}</td>
                    <td class="px-4 py-3.5 text-slate">
                      {[wsItem.material, wsItem.finish].filter(Boolean).join(' / ') || '-'}
                    </td>
                    <td class="px-4 py-3.5 font-mono text-xs text-ink whitespace-nowrap">{dimText}</td>
                    <td class="px-4 py-3.5 text-end whitespace-nowrap">
                      <div class="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onToggleCompare(p)}
                          class={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                            inCmp ? 'border-accent bg-accent-soft text-accent-deep' : 'border-black/15 text-slate hover:text-ink'
                          }`}
                        >
                          {inCmp ? workspace.compared : workspace.compare}
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleBag(p)}
                          class={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-medium ${
                            inBag ? 'bg-accent text-white' : 'bg-ink text-white hover:bg-ink-soft'
                          }`}
                        >
                          {inBag ? workspace.inBag : workspace.addToBag}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Numbered pagination with ellipsis */}
      {totalPages > 1 && (
        <nav aria-label="Pagination" class="mt-10 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            class="btn-outline min-h-9 px-4 py-1.5 text-xs"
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
                class={`min-h-9 min-w-9 cursor-pointer rounded-full px-3 text-xs font-medium transition-colors ${
                  it === page ? 'bg-ink text-white' : 'border border-black/15 bg-white text-ink hover:border-ink'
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
            class="btn-outline min-h-9 px-4 py-1.5 text-xs"
          >
            {labels.nextPage}
          </button>
        </nav>
      )}
    </div>
  );
}
