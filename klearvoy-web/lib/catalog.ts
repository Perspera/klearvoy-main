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

import type { Contract, Schemas } from './contract';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || '';
const REQUEST_TIMEOUT_MS = 6000;

/**
 * 系列字典项（`GET /api/series` 的返回体）。
 *
 * 契约里系列/材质/安装方式**共用同一个** `DictResponse`，所以这里要减掉两项：
 * - `code`：`series` 表根本没有 `code` 列（材质与安装方式才有），响应里恒为 `null`；
 * - `version`：乐观锁令牌，前台从不编辑字典、不消费它。
 *
 * `nameEn` / `slug` / `description` 保持可空：前两列是 V2 迁移才加的，旧数据没补；
 * `description` 建表时就是可空。`id` / `name` 是 NOT NULL，故加进必填。
 *
 * ⚠️ 不要退回手写 interface——契约改名时它会静默变成 `undefined`（系列磁贴、下载页、
 * 系列落地页会一起退化），而 `tsc` 不会报。
 */
export type SeriesItem = Omit<Contract<Schemas['DictResponse'], 'id' | 'name'>, 'code' | 'version'>;

/**
 * 产品条目（`GET /api/products` 的返回体，公开读接口）。
 *
 * **字段名与字段类型来自后端契约**（`ProductResponse`），**"哪些字段一定在"来自数据库约束**
 * （`V1__baseline.sql` 的 `products` 建表语句）。契约本身把 NOT NULL 的列也标成可选，
 * 因为 DTO 上没有 Jakarta 校验注解、springdoc 推不出 `required`。
 *
 * 三处需要说明的判断：
 * - **"键一定在"与"值可能为 null"是两件事**：第二个类型参数列的是前者。
 *   `subtype` / `imagePath` / `seriesNameEn` / `seriesSlug` 都在列表里，
 *   因为 `ProductResponse` 没有类级 `@JsonInclude(NON_NULL)`，它们会以 `null` 出现而不是消失；
 * - **`installationMethodName` / `materialName` 也一定在**：`ProductResponse.fromEntity`
 *   在字典查不到时回退成代码本身，而代码列是 NOT NULL，所以它永远不会是 null；
 * - **`images` 一定在且是数组**：`parseImagePaths` 把 null/空串折成 `[]`
 *   （"空数组"与"null"是两件事，标成可空会让调用方去防一个不存在的 null）；
 * - **`status` / `creator` / `remark` / `version` / `createdAt` / `updatedAt` 不在镜像里**：
 *   前四个是内部字段（公开读接口由 `stripInternal` 抹掉，`@JsonInclude(NON_NULL)`
 *   让键直接不出现在 JSON 里），后两个前台不展示。不声明它们 = 声明"前台只消费这些"。
 *
 * ⚠️ 这份清单必须与 `lib/api.ts` 的 `ProductResponse` 保持一致（那边是公开读 + 管理端的并集）。
 * 两边不一致的症状是"同一个后端字段在管理端是必填、在前台是可空"，而它只在把一份对象
 * 传给另一边的函数时才报错，很难一眼看出根因。
 */
export type CatalogProduct = Omit<
  Contract<
    Schemas['ProductResponse'],
    | 'id'
    | 'companyCode'
    | 'nameCn'
    | 'nameEn'
    | 'installationMethod'
    | 'installationMethodName'
    | 'material'
    | 'materialName'
    | 'seriesId'
    | 'seriesName'
    | 'seriesNameEn'
    | 'seriesSlug'
    | 'subtype'
    | 'imagePath'
    | 'images'
  >,
  'status' | 'creator' | 'remark' | 'version' | 'createdAt' | 'updatedAt'
>;

/**
 * 统一响应信封（本地泛型）。
 *
 * 契约给不了泛型：springdoc 为每个被包装的类型各生成一个 `ApiResponseXxx`
 * （`ApiResponseListDictResponse` / `ApiResponsePageProductResponse` / …），没有"泛型信封"。
 * 所以借其中一个的字段集合当模板，再把 `data` 换成本地的 `T`。借哪个不重要
 * （信封字段是同一套），但**必须借一个**并写死在这里。
 *
 * ⚠️ 这不是形式主义：`getJson` 拿 `json.success` 当"这次响应是否有效"的判据。
 * 手写信封的话，后端把 `success` 改名后它会**静默**变成 falsy —— 首页系列磁贴、
 * 产品网格、下载页会一起退化成静态回退，而控制台一条错都没有。
 * 从契约派生之后，改名会变成编译错误。
 */
type ApiEnvelope<T> = Omit<Contract<Schemas['ApiResponseListDictResponse'], 'success'>, 'data'> & {
  data?: T;
};

/**
 * 分页响应里的 `content`。
 *
 * ⚠️ **嵌套位置必须显式重包**：生成产物在嵌套处写的是
 * `components["schemas"]["ProductResponse"]`——那是**未收窄的原始 schema**（全可选）。
 * 直接沿用会让 `CatalogProduct` 的严格性只在外层生效、**嵌套一层就静默退化**。
 * `lib/api.ts` 的 `SettingsResponse.groups` / `LoginResponse.user` /
 * `BatchUploadResponse.successFiles` 三处是同一个坑。
 */
type ProductPageContent = Omit<Schemas['PageProductResponse'], 'content'> & {
  content?: CatalogProduct[];
};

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
    // 联合类型里的 `CatalogProduct[]` 是**运行时容错**（裸数组也收下），不是"契约有两种形状"：
    // `/api/products` 契约上是分页响应，所以 `content` 这个名字一旦漂移，`ProductPageContent`
    // 会立刻报错——而不是像手写类型那样静默返回 []（首页产品网格整片消失且没有报错）。
    productsPromise = getJson<ProductPageContent | CatalogProduct[]>(
      `/api/products?page=0&size=${limit}`
    ).then((data) => {
      if (Array.isArray(data)) return data;
      if (data && Array.isArray(data.content)) return data.content;
      return [];
    });
  }
  return productsPromise;
}

/**
 * 系列磁贴的聚合结果（`groupBySeries` 现算出来的，**不是**后端 DTO）。
 *
 * 名字那三个字段直接从 `SeriesItem` 取，**不重抄一遍**：它们是同一条记录的同一批字段，
 * 重抄就多一个"改一边忘一边"的漂移源——这个类型此前正是重抄的，还为此专门写了一段
 * "为什么要跟 `SeriesItem` 对齐写成 `string | null`"的注释。
 */
export type SeriesGroup = Pick<SeriesItem, 'name' | 'nameEn' | 'slug'> & {
  count: number;
  /** 代表图：首个有图产品的第一张图；可能一条带图的都没有。 */
  image?: string;
};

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

/**
 * 产品列表的筛选地址 —— **唯一口径**（页内筛选与站内链接共用）。
 *
 * 为什么必须收敛成一处：`?series=` / `?category=` 这对参数原先只在 `ProductsClient` 的
 * `syncUrl` 里拼过一次，卡片要链到同一个筛选时就会再拼一遍。两处口径一旦漂移，交出来的
 * 是一批"点了没反应"的链接 —— `ProductsClient` 只在**筛选值命中真实数据**时才采用它
 * （`products.some((p) => p.material === urlMaterial)`），对不上的 URL 不会报错，只会
 * 安静地显示全量列表。这与 `newsDetailPath` / `caseDetailPath` 是同一条约定。
 *
 * ⚠️ `material` 收的是**后端材质代码**（`product.material`，如 `steel`），不是显示名
 * （`materialName`）—— 与 `/api/products?category=` 及 `activeMaterial` 的判定同源。
 * 传显示名会得到一个永远匹配不上的 URL。
 */
export function productsFilterPath(
  filter: { series?: string | null; material?: string | null } = {}
): string {
  const params = new URLSearchParams();
  const series = text(filter.series);
  const material = text(filter.material);
  if (series) params.set('series', series);
  if (material) params.set('category', material);
  const qs = params.toString();
  return qs ? `/products?${qs}` : '/products';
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
