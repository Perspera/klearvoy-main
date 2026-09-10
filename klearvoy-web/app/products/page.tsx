import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import ProductsClient from './ProductsClient';
import { OPEN_GRAPH_SHARED } from '../shared-metadata';
import { resolveLang } from '@/lib/lang';
import { dictFor } from '@/lib/locale-dict';
import type { ProductResponse } from '@/lib/api';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || '';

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
  };
}

async function getProducts(): Promise<{ products: ProductResponse[]; error?: string }> {
  try {
    // 为什么保持 cache:'no-store' + size=500（对应《项目优化审核报告》C1）：
    // ① 列表筛选全部在客户端做，服务端分页要连前端筛选状态机一起改；
    // ② 改成 revalidate 缓存会让"后台改产品 → 前台生效"变成延迟生效，这是 B2B 场景的
    //    真实业务回退，不宜在未确认的情况下引入；
    // ③ 当前产品数为两位数，离 500 很远。
    // 触发重新评估的条件：产品数接近 500，或该接口 P95 明显变慢。
    // 已知缺口：产品数真超过 500 时这里会静默截断，没有任何提示。
    const res = await fetch(`${API_BASE_URL}/api/products?page=0&size=500`, {
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
    });

    if (!res.ok) {
      return { products: [], error: `Server responded with ${res.status}` };
    }

    const json = await res.json();

    if (json.success && json.data) {
      // PageResponse 格式: data.content 包含产品数组
      if (json.data.content && Array.isArray(json.data.content)) {
        return { products: json.data.content };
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

export default async function ProductsPage({
  searchParams,
}: {
  // Next 16：searchParams 是 Promise，必须 await。
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const { products, error } = await getProducts();

  return (
    <ProductsClient
      products={products}
      fetchError={error}
      // series = 系列名（首页磁贴传入）；category = 材质代码（与后端 /api/products?category= 语义一致）
      initialSeries={firstParam(params.series)}
      initialMaterial={firstParam(params.category)}
    />
  );
}
