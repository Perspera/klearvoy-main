/**
 * 前台目录数据读取层（系列 / 产品）。
 *
 * 设计约束：
 * - 首页产品区块与静态回退都在客户端渲染，后端抖动时**绝不能白屏或空网格**：
 *   因此这里所有函数都不抛异常，失败一律返回空数组，由调用方回退到静态展示。
 * - 模块级 promise 缓存：同一次页面加载内多个消费方只发一次请求。
 * - 超时保护：后端挂起时不长期占用连接，超时即返回空数组走回退分支。
 */

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || '';
const REQUEST_TIMEOUT_MS = 6000;

export interface SeriesItem {
  id: number;
  name: string;
  description?: string;
}

export interface CatalogProduct {
  id: number;
  companyCode?: string;
  nameCn?: string;
  nameEn?: string;
  material?: string;
  materialName?: string;
  seriesId?: number;
  seriesName?: string;
  subtype?: string;
  imagePath?: string;
  images?: string[];
}

interface ApiEnvelope<T> {
  success?: boolean;
  data?: T;
}

async function getJson<T>(path: string): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as ApiEnvelope<T>;
    if (json && json.success && json.data !== undefined) return json.data;
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

let seriesPromise: Promise<SeriesItem[]> | null = null;

/** 公开系列字典（GET /api/series，后端 SecurityConfig 已 permitAll）。失败返回 []。 */
export function fetchSeries(): Promise<SeriesItem[]> {
  if (!seriesPromise) {
    seriesPromise = getJson<SeriesItem[]>('/api/series').then((list) =>
      Array.isArray(list)
        ? list.filter((s) => s && typeof s.name === 'string' && s.name.trim() !== '')
        : []
    );
  }
  return seriesPromise;
}

let productsPromise: Promise<CatalogProduct[]> | null = null;

/** 公开产品列表（仅用于给系列配图 / 计数）。失败返回 []。 */
export function fetchProducts(limit = 200): Promise<CatalogProduct[]> {
  if (!productsPromise) {
    productsPromise = getJson<{ content?: CatalogProduct[] } | CatalogProduct[]>(
      `/api/products?page=0&size=${limit}`
    ).then((data) => {
      if (Array.isArray(data)) return data;
      if (data && Array.isArray(data.content)) return data.content;
      return [];
    });
  }
  return productsPromise;
}

export interface SeriesGroup {
  name: string;
  count: number;
  image?: string;
}

/** 按系列聚合产品：系列名 + 产品数 + 代表图（首个有图产品的第一张图）。 */
export function groupBySeries(products: CatalogProduct[]): SeriesGroup[] {
  const map = new Map<string, SeriesGroup>();
  for (const product of products) {
    const name = (product.seriesName || '').trim();
    if (!name) continue;
    const image =
      (product.images && product.images.length > 0 ? product.images[0] : product.imagePath) || undefined;
    const existing = map.get(name);
    if (existing) {
      existing.count += 1;
      if (!existing.image && image) existing.image = image;
    } else {
      map.set(name, { name, count: 1, image });
    }
  }
  return Array.from(map.values());
}

/**
 * 首页/页脚要展示的系列磁贴数据源。
 * 以 /api/series 的字典顺序为准（结果稳定），并用 /api/products 补上产品数与代表图；
 * 只保留**至少有一个产品**的系列，避免出现点进去是空列表的磁贴。
 * 系列字典不可用时退回按产品聚合的顺序，两者都拿不到时返回空数组（调用方走静态回退）。
 */
export async function fetchSeriesGroups(): Promise<SeriesGroup[]> {
  const [series, products] = await Promise.all([fetchSeries(), fetchProducts()]);
  const grouped = groupBySeries(products);
  if (series.length === 0) return grouped;

  const byName = new Map(grouped.map((g) => [g.name, g]));
  const ordered: SeriesGroup[] = [];
  for (const item of series) {
    const group = byName.get(item.name.trim());
    if (group) ordered.push(group);
  }
  return ordered.length > 0 ? ordered : grouped;
}

/** 从产品列表去重出材质选项（key 为后端材质代码，与 /api/products?category= 语义一致）。 */
export function collectMaterials(products: CatalogProduct[]): { code: string; label: string }[] {
  const map = new Map<string, string>();
  for (const product of products) {
    const code = (product.material || '').trim();
    if (!code) continue;
    if (!map.has(code)) map.set(code, (product.materialName || code).trim());
  }
  return Array.from(map, ([code, label]) => ({ code, label }));
}
