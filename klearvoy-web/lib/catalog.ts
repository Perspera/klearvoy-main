/**
 * 前台目录数据读取层（系列 / 产品）。
 *
 * 设计约束：
 * - 首页产品区块与静态回退都在客户端渲染，后端抖动时**绝不能白屏或空网格**：
 *   因此这里所有函数都不抛异常，失败一律返回空数组，由调用方回退到静态展示。
 * - 模块级 promise 缓存：同一次页面加载内多个消费方只发一次请求。
 * - 超时保护：后端挂起时不长期占用连接，超时即返回空数组走回退分支。
 *
 * **本模块是浏览器端的**：用相对路径 `/api`（同域 Nginx 反代）。服务端组件取数请用
 * `lib/server-api.ts` —— 服务端 `fetch()` 不接受相对 URL（空 base 下会抛 "Failed to parse URL"）。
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
  /** 后端 ProductUpdateRequest 的字段都是可选的，接口可能回 null，因此这里显式接受 null。 */
  companyCode?: string | null;
  nameCn?: string | null;
  nameEn?: string | null;
  installationMethod?: string | null;
  installationMethodName?: string | null;
  material?: string | null;
  materialName?: string | null;
  seriesId?: number;
  seriesName?: string | null;
  subtype?: string | null;
  imagePath?: string | null;
  images?: string[] | null;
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

/** 名称字段可能为 null/undefined（后端 ProductUpdateRequest 的字段都是可选的）。 */
function text(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * 按语言取产品名，并做双向回退。
 *
 * 修复的问题：详情页此前写的是 `isZh ? nameCn : nameEn`，任一侧为空就会把字面量
 * `undefined` 渲染进 <h1>。而服务端的 metadata 与 JSON-LD 用的是带回退的写法——
 * 同一页面两套取名逻辑，必然出现"标题和正文不一致"。这里收敛成唯一实现，服务端与
 * 客户端都从这里取，保证可见 <h1>、面包屑、<title>、结构化数据四处永远同名。
 */
export function productDisplayName(product: CatalogProduct, lang: string): string {
  const cn = text(product.nameCn);
  const en = text(product.nameEn);
  const code = text(product.companyCode);
  const preferred = lang === 'zh' ? cn : en;
  const fallback = lang === 'zh' ? en : cn;
  return preferred || fallback || code;
}

/**
 * 图集：优先多图字段，否则退到封面单图。
 * 过滤空串——`<Image src="">` 会让 next/image 抛错并渲染成破图。
 */
export function productImages(product: CatalogProduct): string[] {
  const list = Array.isArray(product.images)
    ? product.images.map(text).filter((url) => url !== '')
    : [];
  if (list.length > 0) return list;
  const cover = text(product.imagePath);
  return cover ? [cover] : [];
}

export interface ProductSpecItem {
  /** 稳定的键，用于 React key，与文案无关。 */
  key: 'series' | 'material' | 'installation' | 'subtype';
  label: string;
  value: string;
}

/**
 * 参数表：顺序固定（系列 → 材质 → 安装方式 → 子类型），缺值的项直接不产出，
 * 避免渲染出空槽（此前详情页是"有则渲染"的散点写法，项数随数据变化且顺序不定）。
 * `t` 用 react-i18next 的 t 函数签名，调用方从 useTranslation() 传入。
 */
export function productSpecs(
  product: CatalogProduct,
  t: (key: string) => string
): ProductSpecItem[] {
  const specs: ProductSpecItem[] = [
    { key: 'series', label: t('productDetail.series'), value: text(product.seriesName) },
    {
      key: 'material',
      label: t('products.material'),
      value: text(product.materialName) || text(product.material),
    },
    {
      key: 'installation',
      label: t('productDetail.installation'),
      value: text(product.installationMethodName) || text(product.installationMethod),
    },
    { key: 'subtype', label: t('productDetail.subtype'), value: text(product.subtype) },
  ];
  return specs.filter((spec) => spec.value !== '');
}
