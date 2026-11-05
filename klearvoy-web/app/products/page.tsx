import type { Metadata } from 'next';
import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import ProductsClient from './ProductsClient';
import ProductsSkeleton from './ProductsSkeleton';
import { OPEN_GRAPH_SHARED, TWITTER_SHARED } from '../shared-metadata';
import { resolveLang } from '@/lib/lang';
import { dictFor } from '@/lib/locale-dict';
import { fetchApi } from '@/lib/server-api';
import type { ProductResponse } from '@/lib/api';
import type { DictOption, SeriesItem } from '@/lib/catalog';
import type { TranslationEntry } from '@/lib/translations';
import { firstParam } from '@/lib/pagination';
import { isProductSearchTooLong } from '@/lib/product-search-limit';
import {
  buildProductsApiPath,
  filterKnownCodes,
  isInvertedSizeRange,
  parseProductQuery,
  resolveDictId,
  resolveSeriesId,
  type ProductQuery,
} from '@/lib/products-query';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';

// 本页此前已继承根布局的 title/description 与 canonical(指向首页)。这里补上本页自己的，
// 让 /products 不再对外声明"我是首页的副本"（canonical 与 sitemap.ts 里 priority 0.9 一致）。
//
// ⚠️ canonical **刻意不按 page 生成 per-page canonical**：`/products?page=2` 与 `/products`
// 是同一份内容的分页，各自声明自指 canonical 会让爬虫把它们当成互相竞争的重复内容。
// 分页统一 canonical 到 `/products`（D 项要求，保持不变）。
export async function generateMetadata(): Promise<Metadata> {
  const lang = resolveLang((await cookies()).get('language')?.value);
  const t = dictFor(lang).products;
  return {
    title: t.title,
    description: t.metaDescription,
    alternates: { canonical: '/products' },
    openGraph: {
      ...OPEN_GRAPH_SHARED,
      url: `${SITE_URL}/products`,
      title: t.title,
      description: t.metaDescription,
    },
    // twitter 与 openGraph 一样是整体替换：不写这块，分享到 X 会沿用首页文案。
    twitter: {
      ...TWITTER_SHARED,
      title: t.title,
      description: t.metaDescription,
    },
  };
}

interface ProductPageData {
  products: ProductResponse[];
  totalElements: number;
  totalPages: number;
  /** 当前页码（**1 起**；后端回显的 0 起 index 已在此 +1）。 */
  page: number;
  /** 已采用的类目代码（字典里没有时收敛为 null = 未按类目筛）。 */
  activeCategory: string | null;
  /** 已采用的风格系列代码。 */
  activeStyle: string | null;
  /** 已解析的结构系列 slug（解析不到时为 null = 未按结构系列筛）。 */
  activeSeries: string | null;
  /** 已采用的材质代码（字典里没有的被剔除）。 */
  activeMaterial: string[];
  /** 已采用的表面处理代码。 */
  activeFinish: string[];
  /** 已采用的安装方式代码。 */
  activeInstall: string[];
  /** 已采用的尺寸下限（mm）。 */
  activeSizeMin: number | null;
  /** 已采用的尺寸上限（mm）。 */
  activeSizeMax: number | null;
  categoryOptions: DictOption[];
  styleOptions: DictOption[];
  seriesOptions: SeriesItem[];
  materialOptions: DictOption[];
  finishOptions: DictOption[];
  installOptions: DictOption[];
  /** 搜索原文超过 200。不发产品请求，页面用现有错误态说明上限。 */
  searchTooLong?: boolean;
  error?: string;
}

/** 取一个公开端点并解出 `data`（信封里的 `success` 为真）；失败返回 null。 */
async function fetchJson(path: string): Promise<unknown> {
  try {
    const res = await fetchApi(path);
    if (!res.ok) return null;
    const json = await res.json();
    return json?.success ? json.data : null;
  } catch {
    return null;
  }
}

/** 公开结构系列字典（已缓存、已 permitAll）。失败返回 []，页面仍能用产品数据渲染。 */
async function fetchSeriesList(): Promise<SeriesItem[]> {
  const data = await fetchJson('/api/series');
  return Array.isArray(data) ? (data as SeriesItem[]) : [];
}

/**
 * 字典响应（`[{ id, code, name?, translations }]`）→ 筛选条用的 `DictOption[]`。
 *
 * 筛选条对字典是**弱依赖**：后端抖动时它应退化成空选项（该维度不生效），而不是把页面拖崩。
 * 所以这里对形状做防御式校验，脏项直接丢弃，不抛异常。
 */
function toDictOptions(data: unknown): DictOption[] {
  if (!Array.isArray(data)) return [];
  const options: DictOption[] = [];
  for (const raw of data) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as { id?: unknown; code?: unknown; name?: unknown; translations?: unknown };
    const id = typeof item.id === 'number' ? item.id : Number(item.id);
    const code = typeof item.code === 'string' ? item.code.trim() : '';
    if (!Number.isFinite(id) || code === '') continue;
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    const translations =
      item.translations && typeof item.translations === 'object'
        ? (item.translations as Record<string, TranslationEntry>)
        : {};
    options.push({ id, code, name, translations });
  }
  return options;
}

async function fetchDictOptions(path: string): Promise<DictOption[]> {
  return toDictOptions(await fetchJson(path));
}

/**
 * 服务端取数：把 URL 解析出的查询翻译成后端请求。
 *
 * 为什么是**服务端**（不再是客户端全量拉取 + 内存筛选）：
 * ① URL 成为唯一状态源，交互走真实导航（`router.push`）→ 浏览器前进/后退天然可用；
 * ② 筛选/分页/搜索下推到 DB，不再受 `size=500` 静默截断限制；
 * ③ 首屏 HTML 就是筛选后的结果（可索引、无内容跳动）。
 *
 * **七个维度**（类目/风格系列/结构系列/材质/表面处理/安装方式/尺寸区间）全部进 URL；
 * 代码型维度（category/style/material/finish/install）先解析/校验成后端认的 id 或 code，
 * 解析不到的**不采用**（脏 URL 不产生空列表）。
 */
async function getProductPageData(query: ProductQuery, rawSearch: string | null): Promise<ProductPageData> {
  // 六份字典与产品页并行取：互不依赖，串行会白等 5 个 RTT。
  const [series, categories, styles, materials, finishes, installs] = await Promise.all([
    fetchSeriesList(),
    fetchDictOptions('/api/product-categories'),
    fetchDictOptions('/api/product-styles'),
    fetchDictOptions('/api/materials'),
    fetchDictOptions('/api/surface-finishes'),
    fetchDictOptions('/api/installation-methods'),
  ]);

  // 代码 → id / slug → id / 多值 code 校验；解析不到的维度不采用。
  const categoryId = resolveDictId(categories, query.categoryCode);
  const styleId = resolveDictId(styles, query.styleCode);
  const seriesId = resolveSeriesId(series, query.seriesSlug);
  const materialCodes = filterKnownCodes(materials, query.materialCodes);
  const finishCodes = filterKnownCodes(finishes, query.finishCodes);
  const installCodes = filterKnownCodes(installs, query.installCodes);

  const activeCategory = categoryId === null ? null : query.categoryCode;
  const activeStyle = styleId === null ? null : query.styleCode;
  // 已解析的系列 slug：命中时用字典里的 slug（把旧的中文名 URL 归一到 slug）。
  const activeSeries = seriesId === null ? null : series.find((s) => s.id === seriesId)?.slug ?? null;

  const empty: ProductPageData = {
    products: [],
    totalElements: 0,
    totalPages: 0,
    page: query.page,
    activeCategory,
    activeStyle,
    activeSeries,
    activeMaterial: materialCodes,
    activeFinish: finishCodes,
    activeInstall: installCodes,
    activeSizeMin: query.sizeMin,
    activeSizeMax: query.sizeMax,
    categoryOptions: categories,
    styleOptions: styles,
    seriesOptions: series,
    materialOptions: materials,
    finishOptions: finishes,
    installOptions: installs,
  };

  // 按 URL 里的原文长度判断，不用已经 trim 过的 query.search。
  // 空格垫满 201 也会被后端 400；先 trim 再放行会变成「没有搜索」。不截断关键字。
  if (isProductSearchTooLong(rawSearch)) {
    return { ...empty, searchTooLong: true };
  }

  // 两端都有且下限大于上限：查询必空。不发产品请求，字段仍回显用户填的两端。
  // 相等或只给一端照常查询。后端不对颠倒区间返回 400，拦截只发生在这一层。
  if (isInvertedSizeRange(query.sizeMin, query.sizeMax)) {
    return empty;
  }

  try {
    const res = await fetchApi(
      buildProductsApiPath({
        page: query.page,
        search: query.search,
        categoryId,
        styleId,
        seriesId,
        materialCodes,
        finishCodes,
        installCodes,
        sizeMin: query.sizeMin,
        sizeMax: query.sizeMax,
        sortBy: query.sort.sortBy,
        sortDir: query.sort.sortDir,
      })
    );

    if (!res.ok) {
      return { ...empty, error: `Server responded with ${res.status}` };
    }

    const json = await res.json();
    if (!json?.success || !json.data || !Array.isArray(json.data.content)) {
      return { ...empty, error: 'Unexpected API response format' };
    }

    return {
      ...empty,
      products: json.data.content as ProductResponse[],
      totalElements: typeof json.data.totalElements === 'number' ? json.data.totalElements : json.data.content.length,
      totalPages: typeof json.data.totalPages === 'number' ? json.data.totalPages : 1,
      // 后端 `number` 是 0 起 index（Spring Data 页号）；前端 URL 与展示统一 1 起 → 这里 +1。
      //
      // ⚠️ 后端**不按总页数收敛**页号：`QueryGuard.page()` 夹负数，也夹绝对上限
      // （`MAX_PAGE`，极大 page 不再原样透传），但**不**按本次查询的 totalPages 收。
      // Spring Data 对仍越界的页返回**空 content**、`number` 回显**夹紧后的页号**。
      // 故 `?page=99`（低于上限）会渲染成 "Page 99 of M" + 空列表。**越界纠正放在
      // `ProductsContent`**（拿到 totalPages 之后、在取数 try/catch 之外，redirect 的抛出
      // 不至于被 catch 吞掉）：有效页数 > 0 且越界时重定向到末页（见 `correctedPageHref`）。
      page: typeof json.data.number === 'number' ? json.data.number + 1 : query.page,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch products';
    console.error('Failed to fetch products:', message);
    return { ...empty, error: message };
  }
}

/**
 * 越过末页的纠偏 URL：保留原查询串，只改 `page`（第 1 页省略参数，与 `ProductsClient` 的
 * 分页链接同口径）。`page` 非法时走这条路径，其余筛选条件不能因为纠偏而丢。
 */
function correctedPageHref(
  params: Record<string, string | string[] | undefined>,
  page: number
): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === 'page' || value === undefined) continue;
    if (Array.isArray(value)) value.forEach((v) => qs.append(key, v));
    else qs.append(key, value);
  }
  if (page > 1) qs.set('page', String(page));
  const search = qs.toString();
  return search === '' ? '/products' : `/products?${search}`;
}

/**
 * 列表页的数据部分。
 *
 * **为什么把它单独拆出来放进页面内的 `<Suspense>`**（OP-86）：服务端要等后端取数才吐 HTML，
 * 期间不能白屏，所以要有一个骨架兜着。以前这个骨架放在**段级** `app/products/loading.tsx` 里
 * —— 段级边界会被**所有子路由继承**，于是 `/products/[id]` 也套在这道边界下：shell 先以 200
 * flush，页面里再调 `notFound()` 就改不动状态码，不存在的产品 URL 全部返回 200（软 404，实测确认）。
 * 骨架挪进页面内之后：列表照样有骨架，而详情页头上没有边界、`notFound()` 能正常给出 404。
 * （详情页自己的 `app/products/[id]/loading.tsx` 同理已删除，否则那道边界又会罩住它。）
 */
async function ProductsContent({ query, rawParams }: {
  query: ProductQuery;
  rawParams: Record<string, string | string[] | undefined>;
}) {
  const rawSearch = firstParam(rawParams.search);
  const data = await getProductPageData(query, rawSearch);

  // C10：`?page=99` 之后后端返回空 content、页号原样回显，页面会渲染「第 99 / M 页 + 空列表」。
  // 拿到 totalPages 后把越界请求纠正到末页（重定向），让 URL 与内容重新一致。
  // 守卫 `totalPages > 0`：完全无数据时 totalPages 为 0，不能往第 0 页跳。
  // 注意：这里在取数的 try/catch **之外**——`redirect()` 靠抛异常实现，放进去会被 catch 吞成错误态。
  if (data.error === undefined && data.totalPages > 0 && data.page > data.totalPages) {
    redirect(correctedPageHref(rawParams, data.totalPages));
  }

  return (
    <ProductsClient
      products={data.products}
      totalElements={data.totalElements}
      totalPages={data.totalPages}
      page={data.page}
      search={data.searchTooLong ? (rawSearch ?? '') : query.search}
      searchTooLong={data.searchTooLong === true}
      activeCategory={data.activeCategory}
      activeStyle={data.activeStyle}
      activeSeries={data.activeSeries}
      activeMaterial={data.activeMaterial}
      activeFinish={data.activeFinish}
      activeInstall={data.activeInstall}
      activeSizeMin={data.activeSizeMin}
      activeSizeMax={data.activeSizeMax}
      sort={query.sort.value}
      categoryOptions={data.categoryOptions}
      styleOptions={data.styleOptions}
      seriesOptions={data.seriesOptions}
      materialOptions={data.materialOptions}
      finishOptions={data.finishOptions}
      installOptions={data.installOptions}
      fetchError={data.error}
    />
  );
}

export default async function ProductsPage({
  searchParams,
}: {
  // Next 16：searchParams 是 Promise，必须 await。
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  // URL 是**唯一状态源**：解析一次，交给取数子组件。交互（筛选/搜索/排序/翻页）走真实导航
  // （`router.push`）改写 URL → 触发服务端重新取数 → 前进/后退天然可用。
  const query = parseProductQuery(params);

  return (
    <Suspense fallback={<ProductsSkeleton />}>
      <ProductsContent query={query} rawParams={params} />
    </Suspense>
  );
}
