import type { Metadata } from 'next';
import { Suspense } from 'react';
import { cookies } from 'next/headers';
import ProductsClient from './ProductsClient';
import ProductsSkeleton from './ProductsSkeleton';
import { OPEN_GRAPH_SHARED, TWITTER_SHARED } from '../shared-metadata';
import { resolveLang } from '@/lib/lang';
import { dictFor } from '@/lib/locale-dict';
import { fetchApi } from '@/lib/server-api';
import type { ProductResponse } from '@/lib/api';
import type { SeriesItem } from '@/lib/catalog';
import {
  buildProductsApiPath,
  isKnownMaterial,
  parseProductQuery,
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

/** 材质字典项（`GET /api/materials`）：`code` 是筛选用的后端材质码，`name` 是显示名。 */
export interface MaterialOption {
  code: string;
  name: string;
}

interface ProductPageData {
  products: ProductResponse[];
  totalElements: number;
  totalPages: number;
  /** 当前页码（**1 起**；后端回显的 0 起 index 已在此 +1）。 */
  page: number;
  /** 已解析的系列 slug（解析不到时为 null = 未按系列筛）。 */
  activeSeries: string | null;
  /** 已采用的材质代码（字典里没有时收敛为 null = 未按材质筛）。 */
  activeMaterial: string | null;
  series: SeriesItem[];
  materials: MaterialOption[];
  error?: string;
}

/** 公开系列字典（已缓存、已 permitAll）。失败返回 []，页面仍能用产品数据渲染。 */
async function fetchSeriesList(): Promise<SeriesItem[]> {
  try {
    const res = await fetchApi('/api/series');
    if (!res.ok) return [];
    const json = await res.json();
    return json?.success && Array.isArray(json.data) ? (json.data as SeriesItem[]) : [];
  } catch {
    return [];
  }
}

/** 公开材质字典（已缓存、已 permitAll）。失败返回 []。 */
async function fetchMaterialList(): Promise<MaterialOption[]> {
  try {
    const res = await fetchApi('/api/materials');
    if (!res.ok) return [];
    const json = await res.json();
    if (!json?.success || !Array.isArray(json.data)) return [];
    return (json.data as { code?: string; name?: string }[])
      .map((item) => ({ code: (item.code ?? '').trim(), name: (item.name ?? '').trim() }))
      .filter((item) => item.code !== '');
  } catch {
    return [];
  }
}

/**
 * 服务端取数：把 URL 解析出的查询翻译成后端请求。
 *
 * 为什么是**服务端**（不再是客户端全量拉取 + 内存筛选）：
 * ① URL 成为唯一状态源，交互走真实导航（`router.push`）→ 浏览器前进/后退天然可用；
 * ② 筛选/分页/搜索下推到 DB，不再受 `size=500` 静默截断限制；
 * ③ 首屏 HTML 就是筛选后的结果（可索引、无内容跳动）。
 */
async function getProductPageData(query: ProductQuery): Promise<ProductPageData> {
  // 系列/材质字典与产品页并行取：三者互不依赖，串行会白等两个 RTT。
  const [series, materials] = await Promise.all([fetchSeriesList(), fetchMaterialList()]);

  // 系列 URL 用 slug（兼容旧中文名），后端只认 seriesId → 解析。解析不到 = 不筛（脏 URL 不产生空列表）。
  const seriesId = resolveSeriesId(series, query.seriesSlug);
  // 材质用后端代码；不在字典里的代码不采用（同上：脏 URL 不产生空列表）。
  const materialCode = isKnownMaterial(materials, query.materialCode) ? query.materialCode : null;
  // 已解析的系列 slug：命中时用字典里的 slug（把旧的中文名 URL 归一到 slug）。
  const activeSeries = seriesId === null ? null : series.find((s) => s.id === seriesId)?.slug ?? null;

  const empty: ProductPageData = {
    products: [],
    totalElements: 0,
    totalPages: 0,
    page: query.page,
    activeSeries,
    activeMaterial: materialCode,
    series,
    materials,
  };

  try {
    const res = await fetchApi(
      buildProductsApiPath({
        page: query.page,
        search: query.search,
        material: materialCode,
        seriesId,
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
      // ⚠️ 后端**不按总页数收敛**页号：`QueryGuard.page()` 只做 `Math.max(page, 0)`（仅夹负数），
      // Spring Data 对越界页返回**空 content**、`number` 回显**请求值**。故 `?page=99` 会渲染成
      // "Page 99 of M" + 空列表。取向**写死**：`page > totalPages` 时**不重定向、不 404**，
      // 交由空态呈现（重定向会牵动 canonical / 爬虫，本批不做）。
      page: typeof json.data.number === 'number' ? json.data.number + 1 : query.page,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch products';
    console.error('Failed to fetch products:', message);
    return { ...empty, error: message };
  }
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
async function ProductsContent({ query }: { query: ProductQuery }) {
  const data = await getProductPageData(query);

  return (
    <ProductsClient
      products={data.products}
      totalElements={data.totalElements}
      totalPages={data.totalPages}
      page={data.page}
      search={query.search}
      activeSeries={data.activeSeries}
      activeMaterial={data.activeMaterial}
      sort={query.sort.value}
      seriesOptions={data.series}
      materialOptions={data.materials}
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
      <ProductsContent query={query} />
    </Suspense>
  );
}
