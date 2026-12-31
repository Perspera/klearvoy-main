/**
 * 前台目录数据读取层（系列 / 产品）。
 *
 * 设计约束：
 * - 首页磁贴由服务端取数后交给客户端渲染；取数失败返回空数组，页面用静态磁贴补满，
 *   后端抖动时**绝不能白屏或空网格**。这里所有函数都不抛异常。
 * - 模块级 promise 缓存：同一次页面加载内多个消费方只发一次请求。**失败不进缓存**（见 `fetchSeries`）。
 * - 超时保护：后端挂起时不长期占用连接，超时即返回空数组走回退分支。
 *
 * **本模块两端的基地址不同**：浏览器走相对路径 `/api`（同域 Nginx 反代），服务端必须是绝对地址
 * —— 服务端 `fetch()` 不接受相对 URL（空 base 下抛 "Failed to parse URL"，`lib/server-api.ts`
 * 头注释记录了那次四个路由全挂的事故）。首页磁贴在服务端取，页脚在浏览器里只读系列字典。
 * **按环境取**而不是靠调用位置侥幸，理由见 `resolveBase()`。
 */

import type { Contract, ProductItem, Schemas, SeriesTranslationEntry } from './contract';
import { isProductSearchTooLong } from './product-search-limit';
import { collectPublicPages } from './public-list-pages';
import { SERVER_FETCH_TIMEOUT_MS, serverApiBase } from './server-api';
import { hasReadableName, pickTranslated, type TranslationEntry, type Translations } from './translations';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || '';
/** 浏览器侧超时。比服务端那 10s 更紧：磁贴取不到就早点回退静态展示，别让首屏空着等。 */
const REQUEST_TIMEOUT_MS = 6000;

/**
 * 取数基地址（按运行环境取，而不是假定调用位置）。
 *
 * ⚠️ 为什么不是写死 `NEXT_PUBLIC_API_URL || ''`：首页磁贴在服务端组件里取数。
 * 若基地址还是空串，`fetch('/api/series')`
 * 会抛 `TypeError: Failed to parse URL` —— 被 `getJson` 的 `catch` 吞成空数组，**改动看起来
 * 只是移动一个 await**。服务端分支直接复用 `lib/server-api.ts#serverApiBase` 的三级解析
 * （`INTERNAL_API_BASE` → `NEXT_PUBLIC_API_URL` → `127.0.0.1:8080`），不在这里再写一份。
 */
function resolveBase(): string {
  return typeof window === 'undefined' ? serverApiBase() : API_BASE_URL;
}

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
 * 公开读产品条目（前台列表 / 详情 / 首页磁贴 / 页脚）。
 *
 * ⚠️ 只是 `lib/contract.ts#ProductItem` 的别名 —— **不要再写一份镜像**。
 * 历史上这里与 `lib/api.ts#ProductResponse` 是两份 40 行镜像，靠注释互相叮嘱
 * "必须与另一边保持一致"；同一个 `category` 可空性坑被解释了两遍，措辞还不一样。
 * 字段清单与"为什么这些键一定在"的全部理由都收在 `ProductItem` 的文档里。
 *
 * 管理端那份是 `AdminProductItem`（= 本类型 + status/creator/remark/version +
 * createdAt/updatedAt）：公开读接口会把内部字段抹掉，所以两者**不能**合并成一个。
 */
export type CatalogProduct = ProductItem;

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
  const timeoutMs = typeof window === 'undefined' ? SERVER_FETCH_TIMEOUT_MS : REQUEST_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${resolveBase()}${path}`, {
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

/**
 * 成功缓存的有效期。与 `getJson` 的 `cache: 'no-store'` 不冲突：
 * `no-store` 只告诉浏览器/框架"这次 fetch 别走 HTTP 缓存"，本模块的 Promise 缓存是
 * **进程内层**，TTL 负责决定"还要不要复用这份内存结果"，两者各管一段。
 * 若没有 TTL，`no-store` 反而让"缓存"只剩这层内存，过期就彻底无人回收。
 */
const CATALOG_CACHE_TTL_MS = 60_000;

let seriesPromise: Promise<SeriesItem[]> | null = null;
/**
 * **成功缓存的写入时刻**。模块级 promise 没有键、也没有过期时间，
 * 这让后台改完数据后同一标签页的前台永远看不到新内容（除非手动刷新）。
 * 60s 是"首页不必每次挂载都打一次接口"与"改完最多等一分钟"之间的折中；
 * 需要立刻看到结果的写路径另外调 `invalidateCatalogCache()`。
 */
let seriesCachedAt = 0;

/** 公开系列字典（GET /api/series，后端 SecurityConfig 已 permitAll）。失败返回 []。 */
export function fetchSeries(): Promise<SeriesItem[]> {
  const now = Date.now();
  // 过期就丢弃旧 promise 重新取；失败分支（`seriesPromise = null`）会在下次调用时立刻重试。
  if (!seriesPromise || now - seriesCachedAt >= CATALOG_CACHE_TTL_MS) {
    seriesCachedAt = now;
    seriesPromise = getJson<SeriesItem[]>('/api/series').then((list) => {
      // ⚠️ **失败不进缓存**：`getJson` 把所有失败（超时 / 5xx / 解析失败 / success!==true）
      // 统一折成 `null` 且从不 reject，所以"失败"在这里的表现就是 `list` 不是数组。
      // 之前直接把它当 `[]` 缓存下来，于是**首屏那一次抖动会被固化**：1GB VPS 上后端重启
      // 窗口 20~150s，撞上一次就整个标签页生命周期内首页系列磁贴与页脚产品列永久为空，
      // 必须整页刷新才恢复。现在把 promise 置回 null，下次调用（下一次挂载 / 重新渲染）
      // 会真的再发一次请求。
      if (!Array.isArray(list)) {
        seriesPromise = null;
        return [];
      }
      // 只保留"至少有一种语言有可用名称"的系列：没有名字的磁贴/链接是空的，不如不显示。
      return list.filter((s) => Boolean(s) && hasReadableName(s.translations));
    });
  }
  return seriesPromise;
}

/** 单页产品条数（原先是个"只在第一次生效"的形参，见下）。首页磁贴不走这一页，见 `fetchAllCatalogProducts`。 */
const PRODUCTS_PAGE_SIZE = 200;

let productsPromise: Promise<CatalogProduct[]> | null = null;
let productsCachedAt = 0;
let allProductsPromise: Promise<CatalogProduct[]> | null = null;
let allProductsCachedAt = 0;

/**
 * 公开产品列表（仅用于给系列配图 / 计数）。失败返回 []。
 *
 * ⚠️ 原签名是 `fetchProducts(limit = 200)`，但 `limit` **只拼进首次请求的 URL**：
 * 模块级 promise 无键，第二次传别的 `limit` 会被静默忽略——一个看起来可配、实际只有
 * 第一次生效的形参，比没有这个参数更误导。现在它是模块常量 `PRODUCTS_PAGE_SIZE`。
 * 首页磁贴要翻完每一页，走 `fetchAllCatalogProducts`，不复用这一页 200 条。
 */
export function fetchProducts(): Promise<CatalogProduct[]> {
  const now = Date.now();
  if (!productsPromise || now - productsCachedAt >= CATALOG_CACHE_TTL_MS) {
    productsCachedAt = now;
    // 联合类型里的 `CatalogProduct[]` 是**运行时容错**（裸数组也收下），不是"契约有两种形状"：
    // `/api/products` 契约上是分页响应，所以 `content` 这个名字一旦漂移，`ProductPageContent`
    // 会立刻报错——而不是像手写类型那样静默返回 []（首页产品网格整片消失且没有报错）。
    productsPromise = getJson<ProductPageContent | CatalogProduct[]>(
      `/api/products?page=0&size=${PRODUCTS_PAGE_SIZE}`
    ).then((data) => {
      if (Array.isArray(data)) return data;
      if (data && Array.isArray(data.content)) return data.content;
      // 同 `fetchSeries`：失败不进缓存（见上面的说明）。
      productsPromise = null;
      return [];
    });
  }
  return productsPromise;
}

/**
 * 首页磁贴用的公开产品列表。按后端单页上限翻页，直到短页。
 *
 * 只取 `page=0&size=200` 会在目录超过 200 条时悄悄丢掉后面的类目（2026 导入是 209 条）。
 * 失败不进缓存：第一页失败得到 []；后面某一页失败则留下已经拿到的，下次调用再试。
 */
export function fetchAllCatalogProducts(): Promise<CatalogProduct[]> {
  const now = Date.now();
  if (!allProductsPromise || now - allProductsCachedAt >= CATALOG_CACHE_TTL_MS) {
    allProductsCachedAt = now;
    allProductsPromise = loadAllCatalogProducts().then((result) => {
      if (!result.cacheable) allProductsPromise = null;
      return result.products;
    });
  }
  return allProductsPromise;
}

async function loadAllCatalogProducts(): Promise<{ products: CatalogProduct[]; cacheable: boolean }> {
  let cacheable = true;
  const products = await collectPublicPages(async (page, size) => {
    const data = await getJson<ProductPageContent | CatalogProduct[]>(
      `/api/products?page=${page}&size=${size}`
    );
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.content)) return data.content;
    cacheable = false;
    return null;
  });
  return { products, cacheable };
}

/**
 * 显式失效入口：清掉本模块的**成功**缓存，下一次调用会重新向后台取数。
 *
 * 为什么需要它：模块级 promise 缓存成功后永不过期（设计上就为了"同一次页面加载只发一次
 * 请求"），但**同一标签页里后台改完字典/产品后，前台缓存不会自己知道** —— 首页系列磁贴、
 * 页脚产品列会继续显示旧数据，且没有任何报错。需要"改完立刻在另一个视图看到"的调用方
 * （例如后台保存后在同一浏览器里预览前台），在写操作成功后调一次本函数即可。
 *
 * ⚠️ **关于「按 lang 分 key」**：本模块的两个请求（`/api/series`、`/api/products`）都**不带
 * 语言参数**——`getJson` 只发 `Content-Type`，不读 cookie/Accept-Language；响应里一次性带回
 * **所有语言的翻译**（`translations` 映射），本地化是在调用方按 `lang` 选键。因此同一次请求
 * 的产物对所有语言都相同，按 `lang` 分 key 只会把同一个请求按语言重复发 N 遍（10 语言站点
 * 就是 10 倍流量），并不会更正确。语言相关的分歧发生在**渲染层**（`pickTranslated`），不在
 * 这一层；若将来后台改成按语言裁字段，再在这里按 lang 分桶。
 */
export function invalidateCatalogCache(): void {
  seriesPromise = null;
  productsPromise = null;
  allProductsPromise = null;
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
    // 封面与详情/卡片同一口径：`productImages()`（结构化图优先，再回退旧列）。
    // 只读 `images`/`imagePath` 时，图只在 `product_images` 里的产品没有代表图。
    const image = productImages(product)[0];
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
 * 首页磁贴（服务端取数后传给 `ProductShowcase`）。
 *
 * **选择：多数产品没有结构系列时按导入类目聚合。**
 * V16 把 2026 导入的 209 条产品 `series_id` 一律置 NULL——源表没有结构系列，
 * 不新建「其他」系列（导入规则见 `scripts/import-2026-products.mjs`）。这些产品序列化后
 * 没有 slug、也没有系列名，`groupBySeries` 会整批跳过，磁贴只能退回静态图。
 * 导入实际写上的维度是类目（`product_categories`，对应表 A 列的 8 个 code）。
 * 没有结构系列的产品占多数时，按类目 `sortOrder` 聚合，链接走已经生效的
 * `/products?category=<code>`，封面取 `productImages()` 的第一张（结构化图优先）。
 * 多数产品仍挂着结构系列时（旧库 / 以后补上 series_id）维持按系列，链到 `/series/<slug>`。
 * 两类都聚不出来时返回 []，页面用静态磁贴补满。
 */
export type HomeShowcaseGroup = {
  kind: 'category' | 'series';
  /** 类目 code，或系列 URL 键（slug，旧数据回退中文名）。 */
  key: string;
  href: string;
  translations: Translations;
  count: number;
  /** 代表图。没有图时缺省，调用方换静态图。传给客户端组件前会收成 `null`。 */
  image?: string | null;
};

export function homeShowcaseGroups(products: CatalogProduct[]): HomeShowcaseGroup[] {
  if (products.length === 0) return [];
  let withSeries = 0;
  for (const product of products) {
    if (seriesKeyFromProduct(product) !== '') withSeries += 1;
  }
  // 严格多数：没有结构系列的多于有结构系列的。正好一半时仍按系列，避免旧数据被类目抢走。
  if (withSeries * 2 < products.length) {
    const byCategory = groupByCategory(products);
    if (byCategory.length > 0) return byCategory;
  }
  return groupBySeries(products).map(seriesTile);
}

function seriesTile(group: SeriesGroup): HomeShowcaseGroup {
  const key = seriesKeyFromGroup(group);
  return {
    kind: 'series',
    key,
    href: `/series/${encodeURIComponent(key)}`,
    translations: group.translations,
    count: group.count,
    image: group.image,
  };
}

function groupByCategory(products: CatalogProduct[]): HomeShowcaseGroup[] {
  const map = new Map<string, HomeShowcaseGroup & { sortOrder: number }>();
  for (const product of products) {
    const code = text(product.category?.code);
    if (code === '') continue;
    const image = productImages(product)[0];
    const sortOrder = product.category?.sortOrder ?? Number.MAX_SAFE_INTEGER;
    const existing = map.get(code);
    if (existing) {
      existing.count += 1;
      if (!existing.image && image) existing.image = image;
      if (sortOrder < existing.sortOrder) existing.sortOrder = sortOrder;
      if (!hasReadableName(existing.translations) && hasReadableName(product.category?.translations)) {
        existing.translations = product.category?.translations ?? {};
      }
    } else {
      map.set(code, {
        kind: 'category',
        key: code,
        href: productsFilterPath({ category: code }),
        translations: product.category?.translations ?? {},
        count: 1,
        image,
        sortOrder,
      });
    }
  }
  return Array.from(map.values())
    .sort((a, b) => a.sortOrder - b.sortOrder || a.key.localeCompare(b.key))
    .map((group) => ({
      kind: group.kind,
      key: group.key,
      href: group.href,
      translations: group.translations,
      count: group.count,
      image: group.image,
    }));
}

/**
 * 系列回退时按 `/api/series` 的字典顺序排，译文以字典为准。
 * 类目磁贴不走这里——页脚单独读系列字典，首页不必为了类目再打一次 `/api/series`。
 */
function orderSeriesTiles(series: SeriesItem[], tiles: HomeShowcaseGroup[]): HomeShowcaseGroup[] {
  if (series.length === 0) return tiles;
  const byKey = new Map(tiles.map((tile) => [tile.key, tile]));
  const ordered: HomeShowcaseGroup[] = [];
  for (const item of series) {
    const key = seriesKeyFromGroup(item);
    const tile = byKey.get(key);
    if (!tile) continue;
    ordered.push({
      ...tile,
      key,
      href: `/series/${encodeURIComponent(key)}`,
      translations: hasReadableName(item.translations) ? item.translations : tile.translations,
    });
  }
  return ordered.length > 0 ? ordered : tiles;
}

/** 首页磁贴。失败或没有可展示的组时返回 []，调用方用静态磁贴。 */
export async function fetchHomeTiles(): Promise<HomeShowcaseGroup[]> {
  const products = await fetchAllCatalogProducts();
  const tiles = homeShowcaseGroups(products);
  const ordered = tiles.length === 0 || tiles[0]?.kind !== 'series' ? tiles : orderSeriesTiles(await fetchSeries(), tiles);
  // 客户端组件的 props 不能带 `undefined`。
  return ordered.map((tile) => ({ ...tile, image: tile.image ?? null }));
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
  const search = searchText(filter.search);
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

/**
 * 搜索词写入 URL。
 *
 * 未超长时仍 trim（空白不进地址）。超长保留原文：先 trim 再放行会把空格垫长收成另一个关键字，
 * 截断则会悄悄搜一段用户没输入的词。上限判断见 `isProductSearchTooLong`。
 */
function searchText(value: string | null | undefined): string {
  if (typeof value !== 'string') return '';
  if (isProductSearchTooLong(value)) return value;
  return value.trim();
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
 * 品名与型号是同一串时，卡片只写一次。
 *
 * 弱译名（「TABLE」对「桌」）是内容问题，这里不改产品数据。只处理两行会逐字重复的情况：
 * 忽略首尾空白和大小写（型号常全大写，译文可能是同码的另一种写法）。
 */
export function productTitleRepeatsModel(name: string, model: string): boolean {
  const left = name.trim().toLowerCase();
  const right = model.trim().toLowerCase();
  return left !== '' && left === right;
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

/**
 * 斜杠、顿号、逗号都算分隔：中文表面处理常把一整族工艺写进一个字段
 * （「灰色/哑灰/喷粉灰/…」），英文译文则已经是族名（Grey、Black）。
 */
const FINISH_FAMILY_SPLIT = /[/／、,，;；|]/;

/**
 * 把表面处理收成可读摘要，不改产品数据。
 *
 * 每一条先取分隔符前的族名（灰色/哑灰/… → 灰色），去重后用「 · 」连接。
 * `max` 是卡片上的上限，超出用省略号，避免和「查看详情」挤在同一行。
 * 详情参数表可以传更大的 `max`，只拆斜杠墙、不藏掉族名。
 */
export function summarizeFinishLabels(labels: readonly string[], max = 3): string {
  const families: string[] = [];
  for (const raw of labels) {
    const family = raw
      .split(FINISH_FAMILY_SPLIT)
      .map((part) => part.trim())
      .find((part) => part !== '');
    if (family && !families.includes(family)) families.push(family);
  }
  if (families.length <= max) return families.join(' · ');
  return `${families.slice(0, max).join(' · ')}…`;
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
    { key: 'finish', label: t('products.finish'), value: summarizeFinishLabels(finishLabels, 8) },
    {
      key: 'installation',
      label: t('productDetail.installation'),
      value: text(product.installationMethodName) || text(product.installationMethod),
    },
    { key: 'subtype', label: t('productDetail.subtype'), value: text(product.subtype) },
  ];
  return specs.filter((spec) => spec.value !== '');
}
