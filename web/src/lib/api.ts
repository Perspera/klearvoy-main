import type { ImageEntry } from './media';

export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  error: { code: string; message: string } | null;
}

export interface DictItem {
  id: string;
  type: string;
  code: string;
  sort_order: number;
  name: string;
  lang: string;
  description?: string;
  style_keywords?: string;
  target_customers?: string;
  price_positioning?: string;
  design_features?: string;
}

export interface SeriesItem {
  id: string;
  slug: string;
  sort_order: number;
  name: string;
  description?: string;
  lang: string;
}

export interface AllDictionaries {
  categories: DictItem[];
  styles: DictItem[];
  finishes: DictItem[];
  materials: DictItem[];
  install_methods: DictItem[];
  series: SeriesItem[];
}

export interface ProductVariant {
  id: string;
  variant_code: string;
  size_text: string;
  length_mm: number | null;
  width_mm: number | null;
  height_mm: number | null;
  thickness_mm: number | null;
  install_method_code: string;
  is_default: boolean;
  sort_order: number;
}

export interface ProductSummary {
  id: string;
  company_code: string;
  sht_model?: string;
  subtype?: string;
  name: string;
  description?: string;
  lang: string;
  series?: { id: string; slug: string; name: string } | null;
  category?: { id: string; code: string; name: string } | null;
  style?: { id: string; code: string; name: string } | null;
  install_method?: { id: string; code: string; name: string } | null;
  materials?: { id: string; code: string; name: string }[];
  finishes?: { id: string; code: string; name: string }[];
  images: ImageEntry[];
  variants?: ProductVariant[];
}

export interface CaseItem {
  id: string;
  sector: string;
  title: string;
  description: string;
  lang: string;
  image: string;
  sort_order: number;
}

export interface NewsItem {
  id: string;
  category: string;
  featured: boolean;
  title: string;
  summary: string;
  content: string;
  lang: string;
  image: string;
  published_at: string;
  sort_order: number;
}

export interface MediaFileItem {
  id: string;
  original_name: string;
  file_type: string;
  suffix: string;
  file_size: number;
  business_type: string;
  business_id: string;
  sensitive: boolean;
  created: string;
}

export interface PaginatedResult<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
  total_pages: number;
}

export function getBuildApiBase(): string {
  if (typeof process !== 'undefined' && process.env?.POCKETBASE_PUBLIC_API) {
    return process.env.POCKETBASE_PUBLIC_API.replace(/\/$/, '');
  }
  return '';
}

async function fetchPublic<T>(path: string, apiBase?: string): Promise<T | null> {
  const base = apiBase ?? getBuildApiBase();
  // During static build without a configured API origin, return null gracefully.
  if (typeof window === 'undefined' && !base) {
    return null;
  }
  const url = `${base}${path}`;
  const maxAttempts = typeof window === 'undefined' ? 4 : 2;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if ((res.status === 429 || res.status === 503) && attempt < maxAttempts - 1) {
        const retryAfter = Number(res.headers.get('retry-after') || '0');
        const waitMs = retryAfter > 0 ? Math.min(retryAfter * 1000, 5000) : 300 * Math.pow(2, attempt);
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        continue;
      }
      if (!res.ok) return null;
      const json = (await res.json()) as ApiEnvelope<T>;
      if (json && json.success) return json.data;
      return null;
    } catch {
      if (attempt < maxAttempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 250 * Math.pow(2, attempt)));
        continue;
      }
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

const ssrDictCache = new Map<string, Promise<AllDictionaries>>();
const ssrAllProductsCache = new Map<string, Promise<ProductSummary[]>>();
const ssrCasesCache = new Map<string, Promise<PaginatedResult<CaseItem>>>();
const ssrNewsCache = new Map<string, Promise<PaginatedResult<NewsItem>>>();
const ssrFilesCache = new Map<string, Promise<MediaFileItem[]>>();

export async function fetchDictionaries(lang: string, apiBase?: string): Promise<AllDictionaries> {
  const empty: AllDictionaries = {
    categories: [],
    styles: [],
    finishes: [],
    materials: [],
    install_methods: [],
    series: [],
  };
  const path = `/api/klearvoy/public/dictionaries?lang=${encodeURIComponent(lang)}`;
  if (typeof window === 'undefined') {
    const key = `${apiBase ?? getBuildApiBase()}|${lang}`;
    const existing = ssrDictCache.get(key);
    if (existing) return existing;
    const promise = fetchPublic<AllDictionaries>(path, apiBase)
      .then((data) => {
        if (!data) {
          ssrDictCache.delete(key);
          return empty;
        }
        return data;
      })
      .catch(() => {
        ssrDictCache.delete(key);
        return empty;
      });
    ssrDictCache.set(key, promise);
    return promise;
  }
  const data = await fetchPublic<AllDictionaries>(path, apiBase);
  return data ?? empty;
}

export async function fetchProducts(
  params: Record<string, string | number | undefined>,
  apiBase?: string,
): Promise<PaginatedResult<ProductSummary>> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') qs.set(k, String(v));
  }
  const data = await fetchPublic<PaginatedResult<ProductSummary>>(
    `/api/klearvoy/public/products?${qs.toString()}`,
    apiBase,
  );
  return data ?? { items: [], page: 1, size: 20, total: 0, total_pages: 0 };
}

export async function fetchAllProducts(
  lang: string,
  options?: { series?: string; includeVariants?: boolean },
  apiBase?: string,
): Promise<ProductSummary[]> {
  const base = apiBase ?? getBuildApiBase();
  const seriesKey = options?.series || '';
  const varKey = options?.includeVariants ? '1' : '0';
  const loadWithStatus = async (): Promise<{ items: ProductSummary[]; complete: boolean }> => {
    const all: ProductSummary[] = [];
    const size = 100;
    let page = 1;
    let complete = true;
    while (page <= 50) {
      const qs = new URLSearchParams({ lang, page: String(page), size: String(size) });
      if (options?.series) qs.set('series', options.series);
      if (options?.includeVariants) qs.set('include_variants', 'true');
      const res = await fetchPublic<PaginatedResult<ProductSummary>>(
        `/api/klearvoy/public/products?${qs.toString()}`,
        apiBase,
      );
      if (!res) {
        complete = false;
        break;
      }
      all.push(...res.items);
      if (page >= res.total_pages || res.items.length < size) break;
      page += 1;
    }
    return { items: all, complete };
  };
  if (typeof window === 'undefined') {
    const key = `${base}|${lang}|${seriesKey}|${varKey}`;
    const existing = ssrAllProductsCache.get(key);
    if (existing) return existing;
    const promise = loadWithStatus()
      .then(({ items, complete }) => {
        if (!complete || items.length === 0) ssrAllProductsCache.delete(key);
        return items;
      })
      .catch(() => {
        ssrAllProductsCache.delete(key);
        return [];
      });
    ssrAllProductsCache.set(key, promise);
    return promise;
  }
  return (await loadWithStatus()).items;
}

export async function fetchProductById(
  id: string,
  lang: string,
  apiBase?: string,
): Promise<ProductSummary | null> {
  if (typeof window === 'undefined') {
    const all = await fetchAllProducts(lang, { includeVariants: true }, apiBase);
    const hit = all.find((p) => p.id === id);
    if (hit) return hit;
  }
  return fetchPublic<ProductSummary>(
    `/api/klearvoy/public/products/${encodeURIComponent(id)}?lang=${encodeURIComponent(lang)}`,
    apiBase,
  );
}

export async function fetchCases(
  lang: string,
  sector?: string,
  size = 100,
  apiBase?: string,
): Promise<PaginatedResult<CaseItem>> {
  const empty: PaginatedResult<CaseItem> = { items: [], page: 1, size, total: 0, total_pages: 0 };
  const qs = new URLSearchParams({ lang, size: String(size), page: '1' });
  if (sector) qs.set('sector', sector);
  const path = `/api/klearvoy/public/cases?${qs.toString()}`;
  if (typeof window === 'undefined') {
    const key = `${apiBase ?? getBuildApiBase()}|${path}`;
    const existing = ssrCasesCache.get(key);
    if (existing) return existing;
    const p = fetchPublic<PaginatedResult<CaseItem>>(path, apiBase).then((d) => {
      if (!d) {
        ssrCasesCache.delete(key);
        return empty;
      }
      return d;
    });
    ssrCasesCache.set(key, p);
    return p;
  }
  const data = await fetchPublic<PaginatedResult<CaseItem>>(path, apiBase);
  return data ?? empty;
}

export async function fetchNews(
  lang: string,
  options?: { category?: string; featured?: boolean; size?: number },
  apiBase?: string,
): Promise<PaginatedResult<NewsItem>> {
  const size = options?.size ?? 100;
  const empty: PaginatedResult<NewsItem> = { items: [], page: 1, size, total: 0, total_pages: 0 };
  const qs = new URLSearchParams({ lang, size: String(size), page: '1' });
  if (options?.category) qs.set('category', options.category);
  if (options?.featured) qs.set('featured', 'true');
  const path = `/api/klearvoy/public/news?${qs.toString()}`;
  if (typeof window === 'undefined') {
    const key = `${apiBase ?? getBuildApiBase()}|${path}`;
    const existing = ssrNewsCache.get(key);
    if (existing) return existing;
    const p = fetchPublic<PaginatedResult<NewsItem>>(path, apiBase).then((d) => {
      if (!d) {
        ssrNewsCache.delete(key);
        return empty;
      }
      return d;
    });
    ssrNewsCache.set(key, p);
    return p;
  }
  const data = await fetchPublic<PaginatedResult<NewsItem>>(path, apiBase);
  return data ?? empty;
}

export async function fetchPublicFiles(apiBase?: string): Promise<MediaFileItem[]> {
  if (typeof window === 'undefined') {
    const key = apiBase ?? getBuildApiBase();
    const existing = ssrFilesCache.get(key);
    if (existing) return existing;
    const p = fetchPublic<{ items: MediaFileItem[] }>('/api/klearvoy/public/files', apiBase).then((d) => {
      if (!d) {
        ssrFilesCache.delete(key);
        return [];
      }
      return d.items ?? [];
    });
    ssrFilesCache.set(key, p);
    return p;
  }
  const data = await fetchPublic<{ items: MediaFileItem[] }>('/api/klearvoy/public/files', apiBase);
  return data?.items ?? [];
}

let cachedSections: { casesPublished: boolean; newsPublished: boolean } | null = null;
let cachedSectionsPromise: Promise<{ casesPublished: boolean; newsPublished: boolean }> | null = null;

export async function fetchPublishedSections(
  apiBase?: string,
): Promise<{ casesPublished: boolean; newsPublished: boolean }> {
  if (typeof window === 'undefined') {
    if (cachedSections) return cachedSections;
    if (cachedSectionsPromise) return cachedSectionsPromise;
    cachedSectionsPromise = Promise.all([
      fetchCases('en', undefined, 1, apiBase),
      fetchNews('en', { size: 1 }, apiBase),
    ])
      .then(([casesRes, newsRes]) => {
        const res = {
          casesPublished: casesRes.total > 0,
          newsPublished: newsRes.total > 0,
        };
        cachedSections = res;
        return res;
      })
      .finally(() => {
        cachedSectionsPromise = null;
      });
    return cachedSectionsPromise;
  }
  const [casesRes, newsRes] = await Promise.all([
    fetchCases('en', undefined, 1, apiBase),
    fetchNews('en', { size: 1 }, apiBase),
  ]);
  return {
    casesPublished: casesRes.total > 0,
    newsPublished: newsRes.total > 0,
  };
}
