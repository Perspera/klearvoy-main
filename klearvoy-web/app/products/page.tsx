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

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';

// 本页此前已继承根布局的 title/description 与 canonical(指向首页)。这里补上本页自己的，
// 让 /products 不再对外声明"我是首页的副本"（canonical 与 sitemap.ts 里 priority 0.9 一致）。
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

async function getProducts(): Promise<{
  products: ProductResponse[];
  totalElements?: number;
  error?: string;
}> {
  try {
    // 为什么保持 cache:'no-store' + size=500（对应《项目优化审核报告》C1）：
    // ① 列表筛选全部在客户端做，服务端分页要连前端筛选状态机一起改；
    // ② 缓存策略在本仓库已经来回改过三次：66b0f83 上 5 分钟 revalidate → 941c0c9 改回
    //    no-store → af6f5c2 又恢复 revalidate → b9bb3df（2026-09-10）再次改回 no-store，
    //    理由是"确保每次请求都获取最新的产品数据"。也就是说当前状态是**有意的产品决策**，
    //    不是遗留疏忽；《优化执行记录-第二轮》§2.3 记的"恢复 revalidate: 300"描述的是
    //    af6f5c2 那个中间状态，已被 b9bb3df 覆盖。
    //    若要再改回缓存，请先确认"后台改产品后前台可以延迟生效"业务上能接受，
    //    否则会是第四次来回。
    // ③ 当前产品数为两位数，离 500 很远。
    // 触发重新评估的条件：产品数接近 500，或该接口 P95 明显变慢。
    // 已知缺口：产品数真超过 500 时这里会静默截断，没有任何提示。
    // 地址由 lib/server-api.ts 解析：生产下 NEXT_PUBLIC_API_URL 为空（浏览器走相对路径），
    // 服务端必须用绝对地址，否则这里会抛 "Failed to parse URL"。
    const res = await fetchApi('/api/products?page=0&size=500');

    if (!res.ok) {
      return { products: [], error: `Server responded with ${res.status}` };
    }

    const json = await res.json();

    if (json.success && json.data) {
      // PageResponse 格式: data.content 包含产品数组
      if (json.data.content && Array.isArray(json.data.content)) {
        // totalElements 用于把"超过 size=500 被静默截断"变成可见提示（见 ProductsClient）
        return { products: json.data.content, totalElements: json.data.totalElements };
      }
      // 兼容直接返回数组
      if (Array.isArray(json.data)) {
        return { products: json.data };
      }
    }

    return { products: [], error: 'Unexpected API response format' };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch products';
    console.error('Failed to fetch products:', message);
    return { products: [], error: message };
  }
}

function firstParam(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/**
 * 列表页的数据部分。
 *
 * **为什么把它单独拆出来放进页面内的 `<Suspense>`**（OP-86）：服务端要等后端全量拉取
 * （`size=500`、`cache:'no-store'`）才吐 HTML，期间不能白屏，所以要有一个骨架兜着。
 * 以前这个骨架放在**段级** `app/products/loading.tsx` 里 —— 段级边界会被**所有子路由继承**，
 * 于是 `/products/[id]` 也套在这道边界下：shell 先以 200 flush，页面里再调 `notFound()`
 * 就改不动状态码，不存在的产品 URL 全部返回 200（软 404，实测确认）。
 * 骨架挪进页面内之后：列表照样有骨架，而详情页头上没有边界、`notFound()` 能正常给出 404。
 * （详情页自己的 `app/products/[id]/loading.tsx` 同理已删除，否则那道边界又会罩住它。）
 */
async function ProductsContent({ params }: { params: { [key: string]: string | string[] | undefined } }) {
  const { products, totalElements, error } = await getProducts();

  return (
    <ProductsClient
      products={products}
      totalElements={totalElements}
      fetchError={error}
      // series = 系列的 URL 键（优先 slug，旧链接可能是中文名）；
      // category = 材质代码（与后端 /api/products?category= 语义一致）
      initialSeries={firstParam(params.series)}
      initialMaterial={firstParam(params.category)}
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

  return (
    <Suspense fallback={<ProductsSkeleton />}>
      <ProductsContent params={params} />
    </Suspense>
  );
}
