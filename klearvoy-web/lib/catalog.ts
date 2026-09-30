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

import type {
  Contract,
  ProductCategoryItem,
  ProductFinishItem,
  ProductImageItem,
  ProductMaterialItem,
  ProductStyleItem,
  ProductTranslationEntry,
  ProductVariantItem,
  Schemas,
  SeriesTranslationEntry,
} from './contract';
import { hasReadableName, pickTranslated, type TranslationEntry, type Translations } from './translations';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || '';
const REQUEST_TIMEOUT_MS = 6000;

/**
 * 系列字典项（`GET /api/series` 的返回体）。
 *
 * 契约里系列已从共用的 `DictResponse` 拆到 `SeriesResponse`（设计文档 §3.4.1 S3）：
 * 系列有 `slug` + 多语言 `translations`，而材质/安装方式只有 `code` + 单值 `name`。
 * 所以这里不再从 `DictResponse` 派生，也不再"减掉 code/version"。
 *
 * - `slug` 是 V9 起的 NOT NULL 唯一键（语言无关的 URL 标识），故必填；
 * - `translations` 恒为对象（无译文时是 `{}`），其**值**由 `SeriesTranslationEntry` 收窄
 *   （`Map<String,X>` 的 `additionalProperties` 值 `$ref` 会被生成器降级成全可选 → 必须重包）；
 * - `version` 是乐观锁令牌，前台从不编辑字典、不消费它，故减掉。
 *
 * ⚠️ 不要退回手写 interface——契约改名时它会静默变成 `undefined`（系列磁贴、下载页、
 * 系列落地页会一起退化），而 `tsc` 不会报。
 */
export type SeriesItem = Omit<
  Contract<Schemas['SeriesResponse'], 'id' | 'slug'>,
  'version' | 'translations'
> & {
  translations: Record<string, SeriesTranslationEntry>;
};

/**
 * 管理端系列条目：与 `SeriesItem` **同形**，但**保留** `version`。
 *
 * 为什么单独一个类型而不是给 `SeriesItem` 加回 `version`：`version` 是乐观锁令牌，
 * **只有后台字典页编辑系列时**才回传（`SeriesUpdateRequest.version` 缺了即 409）；
 * 前台（首页磁贴、下载页、系列落地页）从不编辑字典，也不消费它——`SeriesItem` 刻意丢掉它，
 * 正是"声明前台只消费这些"。管理端需要令牌，故在 `SeriesItem` 基础上把 `version` 加回来。
 */
export type AdminSeriesItem = SeriesItem & { version?: number };

/**
 * 筛选条用的字典项（类目 / 风格系列 / 材质 / 表面处理 / 安装方式共用的形状）。
 *
 * 五个字典的主表都是「`code` 单列 + `*_translations` 多语言表」范式（材质/安装方式另有单列
 * `name` 作扁平回退）。筛选条只需要三样东西：`id`（拼后端 `categoryId`/`styleId`）、
 * `code`（进 URL，语言无关）、`translations`（按访客语言显示）。`name` 是扁平回退名
 * （材质/安装方式有；类目/风格/表面处理为空串）。
 *
 * 为什么不用 `any` 或契约里的完整响应类型：筛选条是**弱依赖**——后端抖动时它应退化成空
 * 选项、而不是把页面拖崩；这里只声明真正会读的字段，多出来的（`sortOrder`/`version`）不收。
 */
export interface DictOption {
  id: number;
  code: string;
  /** 扁平回退名（材质/安装方式有；其余字典为空串）。 */
  name: string;
  translations: Record<string, TranslationEntry>;
}

/** 字典项显示名：按访客语言取 `translations.name` → 扁平回退名 → `code`（永不为空）。 */
export function dictOptionLabel(option: DictOption, lang: string): string {
  return pickTranslated(option.translations, lang, 'name') || text(option.name) || option.code;
}

/**
 * 产品条目（`GET /api/products` 的返回体，公开读接口）。
 *
 * **字段名与字段类型来自后端契约**（`ProductResponse`），**"哪些字段一定在"来自数据库约束**
 * （`V1__baseline.sql` 的 `products` 建表语句 + V9 起 `series.slug` 为 NOT NULL）。契约本身
 * 把 NOT NULL 的列也标成可选，因为 DTO 上没有 Jakarta 校验注解、springdoc 推不出 `required`。
 *
 * 三处需要说明的判断：
 * - **"键一定在"与"值可能为 null"是两件事**：第二个类型参数列的是前者。
 *   `subtype` / `imagePath` 都在列表里，因为 `ProductResponse` 没有类级 `@JsonInclude(NON_NULL)`，
 *   它们会以 `null` 出现而不是消失；
 * - **`installationMethodName` / `materialName` 也一定在**：`ProductResponse.fromEntity`
 *   在字典查不到时回退成代码本身，而代码列是 NOT NULL，所以它永远不会是 null；
 * - **`images` 一定在且是数组**：`parseImagePaths` 把 null/空串折成 `[]`
 *   （"空数组"与"null"是两件事，标成可空会让调用方去防一个不存在的 null）；
 * - **`seriesSlug` / `seriesId` 不再保证非空**（T04）：`series_id` 现在可空（2026 导入的 209 条
 *   产品全为 NULL），后端把它们序列化成 `null`。取值一律 `?? null` 兜底，**不要**假定有值；
 * - **T03 聚合字段一定在**：`category`/`style`（可空 ManyToOne，值可为 `null`）、
 *   `materials`/`finishes`/`variants`/`productImages`（恒为数组，无数据时空数组）。
 *   嵌套 `translations` 已由 `lib/contract.ts` 的条目类型重包（防"外层严、嵌套松"地静默退化）。
 * - **`translations` / `seriesTranslations` 一定在且恒为对象**：名称/描述已随 B11 迁到
 *   `product_translations` / `series_translations`（一行一语言），无译文时后端给 `{}`（不是 null）。
 *   它们的**值**由 `ProductTranslationEntry` / `SeriesTranslationEntry` 收窄——`Map<String,X>`
 *   生成 `additionalProperties`，其值的 `$ref` 会被生成器降级成全可选，故必须显式重包，
 *   否则"外层严、嵌套松"地**静默**退化（`lib/api.ts` 的 `SettingsResponse.groups` 是同一个坑）；
 * - **`status` / `creator` / `remark` / `version` / `createdAt` / `updatedAt` 不在镜像里**：
 *   前四个是内部字段（公开读接口由 `stripInternal` 抹掉，`@JsonInclude(NON_NULL)`
 *   让键直接不出现在 JSON 里），后两个前台不展示。不声明它们 = 声明"前台只消费这些"。
 *
 * ⚠️ 名称/描述**不再是扁平字段**：`nameCn`/`nameEn`/`descriptionCn`/`descriptionEn` 已迁到
 * `translations`，系列的 `seriesName`/`seriesNameEn` 换成了 `seriesTranslations`。
 * 取值一律走 `lib/translations.ts#pickTranslated`（唯一回退链口径）。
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
    | 'installationMethod'
    | 'installationMethodName'
    | 'material'
    | 'materialName'
    | 'subtype'
    | 'imagePath'
    | 'images'
  >,
  | 'status'
  | 'creator'
  | 'remark'
  | 'version'
  | 'createdAt'
  | 'updatedAt'
  | 'translations'
  | 'seriesTranslations'
  | 'category'
  | 'style'
  | 'materials'
  | 'finishes'
  | 'variants'
  | 'productImages'
> & {
  translations: Record<string, ProductTranslationEntry>;
  seriesTranslations: Record<string, SeriesTranslationEntry>;
  // ⚠️ `category`/`style` 是**可空** ManyToOne，后端序列化成 null；但 openapi-typescript
  // 遇到"`type` 与 `$ref` 并存"会**丢掉 null**，只生成 `category?: ProductCategoryResponse`。
  // 所以本地只保留"键可能在"（不写 `| null`），取值一律 `?.`/`?? null` 兜底——
  // 与 `lib/api.ts` 的 `ProductResponse` 严格一致，避免同一份对象在两边之间赋值时报错。
  category?: ProductCategoryItem;
  style?: ProductStyleItem;
  materials: ProductMaterialItem[];
  finishes: ProductFinishItem[];
  variants: ProductVariantItem[];
  productImages: ProductImageItem[];
};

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
      // 只保留"至少有一种语言有可用名称"的系列：没有名字的磁贴/链接是空的，不如不显示。
      Array.isArray(list) ? list.filter((s) => Boolean(s) && hasReadableName(s.translations)) : []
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
 * `translations` 直接从产品响应上的 `seriesTranslations` 取，**不重抄成 `name`/`nameEn`**：
 * 名称已是"一行一语言"的映射，重抄成固定双语字段就等于把多语言能力又压回两列——那正是
 * 本次迁移要消灭的形态。显示名统一走 `seriesDisplayName()`（`pickTranslated` 的回退链）。
 */
export type SeriesGroup = {
  /** 语言无关的系列键（slug，V9 起是 NOT NULL 唯一键）。 */
  slug: string;
  /** 该系列的多语言名称/描述（键=语言码）。 */
  translations: Record<string, SeriesTranslationEntry>;
  count: number;
  /** 代表图：首个有图产品的第一张图；可能一条带图的都没有。 */
  image?: string;
};

/** 系列的 URL 键：优先 slug（各语言一致），没有则回退中文名（兼容 `?series=1条形` 这类旧链接）。 */
export function seriesKeyFromProduct(
  product: Pick<CatalogProduct, 'seriesSlug' | 'seriesTranslations'>
): string {
  const slug = text(product.seriesSlug);
  if (slug !== '') return slug;
  // V9 之前 slug 可空、链接键是中文系列名；保留回退以兼容存量外链/收藏。
  return text(pickTranslated(product.seriesTranslations, 'zh', 'name'));
}

/** 系列在产品卡片/筛选条上的显示名（回退链见 `lib/translations.ts`）。 */
export function seriesLabelFromProduct(
  product: Pick<CatalogProduct, 'seriesTranslations'>,
  lang: string
): string {
  return pickTranslated(product.seriesTranslations, lang, 'name');
}

/** 系列磁贴（首页/页脚/下载页）的显示名。 */
export function seriesDisplayName(group: { translations?: Translations }, lang: string): string {
  return pickTranslated(group.translations, lang, 'name');
}

/** 系列磁贴的链接键：有 slug 用 slug，否则回退中文名。 */
export function seriesKeyFromGroup(group: { slug?: string | null; translations?: Translations }): string {
  return text(group.slug) || text(pickTranslated(group.translations, 'zh', 'name'));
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
 *
 * ⚠️ 也被 `/products?series=<key>` 的**服务端解析**复用（`lib/products-query.ts#resolveSeriesId`）：
 * 那里把 URL 里的 slug（或旧的中文名）解析成后端要的 `seriesId`。两处必须同一口径——
 * 系列页点得进去、列表页筛不出来，就是这条被拆成两份的典型症状。
 */
export function findSeriesByKey<T extends { slug?: string | null; translations?: Translations }>(
  series: readonly T[],
  key: string
): T | null {
  const target = (key ?? '').trim();
  if (target === '') return null;
  return (
    series.find((s) => text(s.slug) === target) ??
    // 旧数据/旧链接：链接键是中文系列名（`/series/1条形`）。
    series.find((s) => text(pickTranslated(s.translations, 'zh', 'name')) === target) ??
    null
  );
}

/**
 * 按系列聚合产品：系列译文 + 产品数 + 代表图（首个有图产品的第一张图）。
 * 聚合键优先用 slug：否则同一系列在中文站（key = 1条形）与英文站（key = one-bar）
 * 会聚成两个组，语言切换时磁贴数量会变。
 */
export function groupBySeries(products: CatalogProduct[]): SeriesGroup[] {
  const map = new Map<string, SeriesGroup>();
  for (const product of products) {
    const key = seriesKeyFromProduct(product);
    if (!key) continue;
    const image =
      (product.images && product.images.length > 0 ? product.images[0] : product.imagePath) || undefined;
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
      if (!existing.image && image) existing.image = image;
      // 首条产品的系列译文可能不全（例如只有 zh）；遇到译文更全的补上。
      if (!hasReadableName(existing.translations) && hasReadableName(product.seriesTranslations)) {
        existing.translations = product.seriesTranslations ?? {};
      }
    } else {
      map.set(key, {
        slug: text(product.seriesSlug),
        translations: product.seriesTranslations ?? {},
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
    const key = seriesKeyFromGroup(item);
    const group = byKey.get(key);
    if (group) {
      // 字典里的译文/slug 更新时以字典为准（产品响应可能是缓存过的旧值）
      ordered.push({
        ...group,
        slug: text(item.slug) || group.slug,
        translations: hasReadableName(item.translations) ? item.translations ?? {} : group.translations,
      });
    }
  }
  return ordered.length > 0 ? ordered : grouped;
}

/**
 * `/products` 的筛选 / 分页 / 排序状态（URL 查询参数的**类型化投影**）。
 *
 * 这是"URL 是唯一状态源"这一口径的形状定义：服务端组件从 `searchParams` 解析出它，
 * 客户端组件把它拼回 URL。两者都只经 `productsFilterPath`，不在别处手拼。
 */
export interface ProductsFilter {
  /** 类目**代码**（语言无关业务键，如 `HANDLE`）→ `?category=`。 */
  category?: string | null;
  /** 风格系列**代码**（如 `MODERN_MINIMAL`）→ `?style=`。 */
  style?: string | null;
  /** 结构系列 URL 键（优先 slug，兼容旧的中文系列名）→ `?series=`。 */
  series?: string | null;
  /** **后端材质代码**（不是显示名）→ `?material=`；多个用逗号分隔。 */
  material?: string | readonly string[] | null;
  /** **后端表面处理代码** → `?finish=`；多个用逗号分隔。 */
  finish?: string | readonly string[] | null;
  /** **后端安装方式代码** → `?install=`；多个用逗号分隔。 */
  install?: string | readonly string[] | null;
  /** 尺寸下限（mm）→ `?sizeMin=`。 */
  sizeMin?: number | string | null;
  /** 尺寸上限（mm）→ `?sizeMax=`。 */
  sizeMax?: number | string | null;
  /** 关键字搜索 → `?search=`。 */
  search?: string | null;
  /** 排序键（白名单内，见 `lib/products-query.ts#PRODUCT_SORT_OPTIONS`）→ `?sort=`；默认值省略。 */
  sort?: string | null;
  /**
   * 页码（**1 起**，人读的页码）→ `?page=`；第 1 页省略（保持裸 `/products` 干净）。
   * 发往后端时的 0/1 转换在 `lib/products-query.ts#buildProductsApiPath`，**全链路唯一**。
   */
  page?: number | null;
}

/**
 * 多值筛选参数 → 去重、去空白、保序的代码数组（接受单个字符串或数组）。
 * 数组写进 URL 时用**逗号分隔**（`code` 是 `[A-Z0-9_]`，不含逗号，安全且 URL 稳定）。
 */
function codeList(value: string | readonly string[] | null | undefined): string[] {
  if (value === null || value === undefined) return [];
  const raw = typeof value === 'string' ? [value] : value;
  const out: string[] = [];
  for (const part of raw) {
    for (const token of String(part).split(',')) {
      const code = token.trim();
      if (code !== '' && !out.includes(code)) out.push(code);
    }
  }
  return out;
}

/** 数值型筛选参数（尺寸）→ 规范化字符串；非法/空返回空串（不写进 URL）。 */
function numberText(value: number | string | null | undefined): string {
  if (value === null || value === undefined) return '';
  // 空串/纯空白视为"没给"：`Number('')` 与 `Number('  ')` 都是 0，不拦会写成 `?sizeMin=0`。
  if (typeof value === 'string' && value.trim() === '') return '';
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) return '';
  return String(num);
}

/**
 * 产品列表的筛选 / 分页 / 排序地址 —— **唯一口径**（页内筛选、分页、卡片链接共用）。
 *
 * 为什么必须收敛成一处：卡片要链到同一个筛选时就会再拼一遍，两处口径一旦漂移，交出来的
 * 是一批"点了没反应"的链接 —— 服务端按 URL 取数，参数名/取值对不上不会报错，只会安静地
 * 显示另一批产品（或全量）。这与 `newsDetailPath` / `caseDetailPath` 是同一条约定。
 *
 * ⚠️ 维度取值分两类：
 * - `category`/`style`/`series` 用**代码/slug**（语言无关，可读、可外链），服务端再解析成 id；
 * - `material`/`finish`/`install` 用**后端代码**（不是显示名）——传显示名会得到一个永远
 *   匹配不上的 URL。
 *
 * 参数顺序固定（category → style → series → material → finish → install → sizeMin → sizeMax
 * → search → sort → page），保证同一状态只产出一个 URL（`URLSearchParams` 保留插入顺序）。
 * `page <= 1` 与空白值一律省略，不留 `?` 或空参数。
 */
export function productsFilterPath(filter: ProductsFilter = {}): string {
  const params = new URLSearchParams();
  const category = text(filter.category);
  const style = text(filter.style);
  const series = text(filter.series);
  const material = codeList(filter.material);
  const finish = codeList(filter.finish);
  const install = codeList(filter.install);
  const sizeMin = numberText(filter.sizeMin);
  const sizeMax = numberText(filter.sizeMax);
  const search = text(filter.search);
  const sort = text(filter.sort);
  if (category) params.set('category', category);
  if (style) params.set('style', style);
  if (series) params.set('series', series);
  if (material.length > 0) params.set('material', material.join(','));
  if (finish.length > 0) params.set('finish', finish.join(','));
  if (install.length > 0) params.set('install', install.join(','));
  if (sizeMin) params.set('sizeMin', sizeMin);
  if (sizeMax) params.set('sizeMax', sizeMax);
  if (search) params.set('search', search);
  if (sort) params.set('sort', sort);
  // `page` 是 1 起的页码：第 1 页省略（否则同一状态会有 /products 与 /products?page=1 两个地址）。
  if (typeof filter.page === 'number' && Number.isFinite(filter.page) && filter.page > 1) {
    params.set('page', String(Math.floor(filter.page)));
  }
  const qs = params.toString();
  return qs ? `/products?${qs}` : '/products';
}

/** 名称字段可能为 null/undefined（后端 ProductUpdateRequest 的字段都是可选的）。 */
function text(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * 按语言取产品名，走 `pickTranslated` 的回退链（请求语言 → en → zh），最终回退公司编码。
 *
 * 修复的问题：详情页此前写的是 `isZh ? nameCn : nameEn`，任一侧为空就会把字面量
 * `undefined` 渲染进 <h1>。而服务端的 metadata 与 JSON-LD 用的是带回退的写法——
 * 同一页面两套取名逻辑，必然出现"标题和正文不一致"。这里收敛成唯一实现，服务端与
 * 客户端都从这里取，保证可见 <h1>、面包屑、<title>、结构化数据四处永远同名。
 *
 * 名称**必须非空**（`<h1>` 不能空），所以两侧都没有译文时回退 `companyCode`。
 */
export function productDisplayName(product: CatalogProduct, lang: string): string {
  return pickTranslated(product.translations, lang, 'name') || text(product.companyCode);
}

/**
 * 按语言取产品**描述**，走与 `productDisplayName` 同一套回退链；
 * **没有任何语言的描述则返回空串**。
 *
 * 为什么**不**像 `productDisplayName` 那样回退到 `companyCode`：
 * 空描述是一个**合法状态**（旧数据没有描述、运营也可以主动清空），调用方正是靠
 * "返回空串"来判断"要不要渲染描述段落 / 要不要走 SEO 的旧拼接回退"。若这里编一个
 * 编码兜底，调用方就再也分不清"有描述"和"没描述"，详情页会渲染出一段只有型号的假描述。
 * 名字必须非空（`<h1>` 不能空），描述可以空——这是两者口径**刻意不同**的地方。
 */
export function productDescription(product: CatalogProduct, lang: string): string {
  return pickTranslated(product.translations, lang, 'description');
}

/**
 * 图集：**首选结构化图片**（`productImages`，来自复活的 `product_images` 表，T03 起），
 * 否则退到遗留 `images`（`image_paths` JSON 镜像）与封面单图。
 * 过滤空串——`<Image src="">` 会让 next/image 抛错并渲染成破图。
 *
 * ⚠️ 详情页/卡片取图**必须**走本函数（它优先用结构化图）。遗留的 `images` 是 `image_paths`
 * JSON 的字符串镜像、只在回滚窗口内保留，直接读它会绕过"图文对照表核对过"的权威来源。
 */
export function productImages(product: CatalogProduct): string[] {
  const structured = Array.isArray(product.productImages)
    ? product.productImages.map((image) => text(image.imagePath)).filter((url) => url !== '')
    : [];
  if (structured.length > 0) return structured;
  const legacy = Array.isArray(product.images)
    ? product.images.map(text).filter((url) => url !== '')
    : [];
  if (legacy.length > 0) return legacy;
  const cover = text(product.imagePath);
  return cover ? [cover] : [];
}

/**
 * 多值维度（材质 / 表面处理）的显示名列表：每条按语言取 `translations.name`
 * → 扁平回退名 → `code`，去重、去空。
 */
function labelList(
  items: readonly { code: string; name: string; translations: Record<string, TranslationEntry> }[],
  lang: string
): string[] {
  const out: string[] = [];
  for (const item of items ?? []) {
    const label = pickTranslated(item.translations, lang, 'name') || text(item.name) || text(item.code);
    if (label !== '' && !out.includes(label)) out.push(label);
  }
  return out;
}

/** 产品类目显示名（按语言取 `category.translations.name`；无类目返回空串）。 */
export function productCategoryLabel(product: CatalogProduct, lang: string): string {
  return pickTranslated(product.category?.translations, lang, 'name');
}

/** 风格系列显示名（按语言取 `style.translations.name`；无风格系列返回空串）。 */
export function productStyleLabel(product: CatalogProduct, lang: string): string {
  return pickTranslated(product.style?.translations, lang, 'name');
}

/** SPU 级材质显示名列表（复合材质拆分后每条一个）。 */
export function productMaterialLabels(product: CatalogProduct, lang: string): string[] {
  return labelList(product.materials, lang);
}

/** SPU 级表面处理/颜色显示名列表（多值拆分后每条一个）。 */
export function productFinishLabels(product: CatalogProduct, lang: string): string[] {
  return labelList(product.finishes, lang);
}

/** 变体的规格原文（去重、去空白、保序）；供尺寸展示与回归测试用。 */
export function productVariantSizes(product: CatalogProduct): string[] {
  const out: string[] = [];
  for (const variant of product.variants ?? []) {
    const size = text(variant.sizeText);
    if (size !== '' && !out.includes(size)) out.push(size);
  }
  return out;
}

export interface ProductSpecItem {
  /** 稳定的键，用于 React key，与文案无关。 */
  key: 'category' | 'series' | 'style' | 'material' | 'finish' | 'installation' | 'subtype';
  label: string;
  value: string;
}

/**
 * 参数表：顺序固定（类目 → 结构系列 → 风格系列 → 材质 → 表面处理 → 安装方式 → 子类型），
 * 缺值的项直接不产出，避免渲染出空槽（此前详情页是"有则渲染"的散点写法，项数随数据变化且顺序不定）。
 * `t` 用 react-i18next 的 t 函数签名，调用方从 useTranslation() 传入；
 * `lang` 用于取**本地化**的名称（类目/风格系列/材质/表面处理/结构系列名都已迁到翻译表）。
 *
 * ⚠️ 规格/尺寸**不在这里**：它属于变体（SKU）维度，由详情页的变体选择器承载
 * （`productVariantSizes` / `ProductDetailClient`），否则"选了某规格"与"参数表列出全部规格"会打架。
 */
export function productSpecs(
  product: CatalogProduct,
  t: (key: string) => string,
  lang: string
): ProductSpecItem[] {
  const materialLabels = productMaterialLabels(product, lang);
  const finishLabels = productFinishLabels(product, lang);
  const specs: ProductSpecItem[] = [
    { key: 'category', label: t('products.category'), value: productCategoryLabel(product, lang) },
    {
      key: 'series',
      label: t('productDetail.series'),
      value: pickTranslated(product.seriesTranslations, lang, 'name'),
    },
    { key: 'style', label: t('products.style'), value: productStyleLabel(product, lang) },
    {
      key: 'material',
      label: t('products.material'),
      // 多值（复合材质）优先；没有结构化材质时回退到遗留的扁平字段（旧 demo 数据）。
      value:
        materialLabels.length > 0
          ? materialLabels.join(' · ')
          : text(product.materialName) || text(product.material),
    },
    { key: 'finish', label: t('products.finish'), value: finishLabels.join(' · ') },
    {
      key: 'installation',
      label: t('productDetail.installation'),
      value: text(product.installationMethodName) || text(product.installationMethod),
    },
    { key: 'subtype', label: t('productDetail.subtype'), value: text(product.subtype) },
  ];
  return specs.filter((spec) => spec.value !== '');
}
