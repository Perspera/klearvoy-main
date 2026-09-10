import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import ProductDetailClient from './ProductDetailClient';
import type { ProductResponse } from '@/lib/api';
import { resolveLang } from '@/lib/lang';
import { dictFor } from '@/lib/locale-dict';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || '';

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (json.success && json.data) return json.data as T;
    return null;
  } catch {
    return null;
  }
}

async function getProduct(id: number): Promise<ProductResponse | null> {
  return fetchJson<ProductResponse>(`${API_BASE_URL}/api/products/${id}`);
}

async function getAllProducts(): Promise<ProductResponse[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/products?page=0&size=500`, {
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!res.ok) return [];
    const json = await res.json();
    if (json.success && json.data?.content && Array.isArray(json.data.content)) {
      return json.data.content;
    }
    return [];
  } catch {
    return [];
  }
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const productId = Number(id);

  if (isNaN(productId)) {
    notFound();
  }

  const product = await getProduct(productId);

  if (!product) {
    notFound();
  }

  // 获取同系列相关产品
  const allProducts = await getAllProducts();
  const relatedProducts = allProducts
    .filter((p) => p.id !== product.id && p.seriesId === product.seriesId)
    .slice(0, 3);

  // 面包屑结构化数据：与页面实际可见的面包屑（ProductDetailClient 顶部 Home / Products / 产品名）
  // 一一对应。服务端按 cookie 语言取同名文案，避免与可见文案不一致。
  const lang = resolveLang((await cookies()).get('language')?.value);
  const dict = dictFor(lang);
  const productName = (lang === 'zh' ? product.nameCn : product.nameEn) || product.nameEn || product.nameCn;
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: dict.productDetail.home, item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: dict.nav.products, item: `${SITE_URL}/products` },
      {
        '@type': 'ListItem',
        position: 3,
        name: productName,
        item: `${SITE_URL}/products/${product.id}`,
      },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      <ProductDetailClient product={product} relatedProducts={relatedProducts} />
    </>
  );
}
