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
  /** 英文名与 URL 标识（V2 迁移新增）。旧数据可能为 null → 前台回退到 name。 */
  nameEn?: string | null;
  slug?: string | null;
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
  /** 系列英文名 / URL 标识（V2 迁移新增），可能为 null。 */
  seriesNameEn?: string | null;
  seriesSlug?: string | null;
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
  /**
   * 英文名（可能缺失）。
   * 与 `SeriesItem` 对齐写成 `string | null`：后端 `DictResponse` 的这两个字段本就可为 null，
   * 而下面两个取值函数一直用 `?? ''` 兜着——类型不写 null 只是"看着更安全"，实际会把
   * 已经正确处理 null 的调用方（如拿 `SeriesItem` 直接调 seriesKeyFromGroup）挡在编译期。
   */
  nameEn?: string | null;
  /** URL 标识（可能缺失 → 调用方回退用 name 拼链接）。 */
  slug?: string | null;
  count: number;
  image?: string;
}

/**
 * 系列名的取值与回退（与产品名、新闻标题同一套口径）：
 * 中文站用 `name`、其余语言优先 `nameEn`，缺失时回退 `name` —— 后台只填了中文系列时，
 * 英文站宁可显示中文，也不能显示空白。
 */
function pickSeriesName(name: string | null | undefined, nameEn: string | null | undefined, lang: string): string {
  const zh = (name ?? '').trim();
  const en = (nameEn ?? '').trim();
  return lang.toLowerCase().startsWith('zh') ? zh || en : en || zh;
}

/** 系列的 URL 键：优先 slug（各语言一致），没有则回退中文名（兼容 `?series=1条形` 这类旧链接）。 */
export function seriesKeyFromProduct(product: Pick<CatalogProduct, 'seriesName' | 'seriesSlug'>): string {
  return (product.seriesSlug ?? '').trim() || (product.seriesName ?? '').trim();
}

/** 系列在产品卡片/筛选条上的显示名。 */
export function seriesLabelFromProduct(
  product: Pick<CatalogProduct, 'seriesName' | 'seriesNameEn'>,
  lang: string
): string {
  return pickSeriesName(product.seriesName, product.seriesNameEn, lang);
}

/** 系列磁贴（首页/页脚）的显示名。 */
export function seriesDisplayName(group: Pick<SeriesGroup, 'name' | 'nameEn'>, lang: string): string {
  return pickSeriesName(group.name, group.nameEn, lang);
}

/** 系列磁贴的链接键：有 slug 用 slug，否则回退 name。 */
export function seriesKeyFromGroup(group: Pick<SeriesGroup, 'name' | 'slug'>): string {
  return (group.slug ?? '').trim() || (group.name ?? '').trim();
}

/**
 * 按 URL 键在系列字典里找系列（系列落地页 `/series/<key>` 用）。
 *
 * 匹配口径必须与 `seriesKeyFromGroup`（生成链接键）**互为逆运算**，否则会出现
 * "磁贴点得进去、直接把 URL 发给客户却 404"：先按 slug 精确匹配，再按系列名回退
 * （旧数据没有 slug，链接里带的是中文名）。
 *
 * 不做大小写归一、不做模糊匹配：URL 键是外部可见的标识，静默地把 `/series/One-Bar`
 * 认成 `one-bar` 会掩盖"链接拼错了"这件事，而错链接正是要靠 404 暴露出来。
 * 参数由 Next 路由解码后传入（`params.slug` 已是明文），这里不再二次解码。
 */
export function findSeriesByKey<T extends { name: string; slug?: string | null }>(
  series: readonly T[],
  key: string
): T | null {
  const target = (key ?? '').trim();
  if (target === '') return null;
  return (
    series.find((s) => (s.slug ?? '').trim() === target) ??
    series.find((s) => (s.name ?? '').trim() === target) ??
    null
  );
}

/**
 * 按系列聚合产品：系列名 + 产品数 + 代表图（首个有图产品的第一张图）。
 * 聚合键优先用 slug：否则同一系列在中文站（key = 1条形）与英文站（key = one-bar）
 * 会聚成两个组，语言切换时磁贴数量会变。
 */
export function groupBySeries(products: CatalogProduct[]): SeriesGroup[] {
  const map = new Map<string, SeriesGroup>();
  for (const product of products) {
    const name = (product.seriesName || '').trim();
    if (!name) continue;
    const key = seriesKeyFromProduct(product);
    const image =
      (product.images && product.images.length > 0 ? product.images[0] : product.imagePath) || undefined;
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
      if (!existing.image && image) existing.image = image;
      if (!existing.nameEn && product.seriesNameEn) existing.nameEn = product.seriesNameEn.trim();
      if (!existing.slug && product.seriesSlug) existing.slug = product.seriesSlug.trim();
    } else {
      map.set(key, {
        name,
        nameEn: product.seriesNameEn?.trim() || undefined,
        slug: product.seriesSlug?.trim() || undefined,
        count: 1,
        image,
      });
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

  const byKey = new Map(grouped.map((g) => [seriesKeyFromGroup(g), g]));
  const ordered: SeriesGroup[] = [];
  for (const item of series) {
    const key = (item.slug ?? '').trim() || item.name.trim();
    const group = byKey.get(key);
    if (group) {
      // 字典里的 slug / 英文名更新时以字典为准（产品响应可能是缓存过的旧值）
      ordered.push({
        ...group,
        name: item.name.trim() || group.name,
        nameEn: (item.nameEn ?? '').trim() || group.nameEn,
        slug: (item.slug ?? '').trim() || group.slug,
      });
    }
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
