import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import ProductDetailClient from './ProductDetailClient';
import { OPEN_GRAPH_SHARED } from '../../shared-metadata';
import type { ProductResponse } from '@/lib/api';
import { productDisplayName, productImages } from '@/lib/catalog';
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

// React 的 cache() 让同一次请求内的重复调用共用一次 fetch：
// generateMetadata 与页面正文都要取同一个产品，若各取一次，详情页会平白多打一次接口。
const getProduct = cache(async function getProduct(id: number): Promise<ProductResponse | null> {
  return fetchJson<ProductResponse>(`${API_BASE_URL}/api/products/${id}`);
});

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

// 产品详情页此前也只能继承根布局的 title/description，canonical 同样指向首页。
// 这里补上按语言取的产品名与描述（描述用语言包里已有的 customizationDescription，
// 产品接口本身没有正文字段可当描述用）。
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const productId = Number(id);
  if (isNaN(productId)) return {};

  const product = await getProduct(productId);
  if (!product) return {};

  const lang = resolveLang((await cookies()).get('language')?.value);
  const dict = dictFor(lang);
  const productName = productDisplayName(product, lang);
  const description = `${productName}. ${dict.productDetail.customizationDescription}`;

  return {
    title: productName,
    description,
    alternates: { canonical: `/products/${product.id}` },
    openGraph: {
      ...OPEN_GRAPH_SHARED,
      url: `${SITE_URL}/products/${product.id}`,
      title: productName,
      description,
    },
  };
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
    .slice(0, 4);

  // 面包屑结构化数据：与页面实际可见的面包屑（ProductDetailClient 顶部 Home / Products / 产品名）
  // 一一对应。服务端按 cookie 语言取同名文案，避免与可见文案不一致。
  const lang = resolveLang((await cookies()).get('language')?.value);
  const dict = dictFor(lang);
  const productName = productDisplayName(product, lang);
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

  // Product 结构化数据：只声明页面上真实可见的信息（名称/编码/图片/系列/材质/安装方式）。
  // 字段名保持 schema.org 惯例（description/sku），不随页面语言切换——这是给机器读的；
  // 其中的文案值按 cookie 语言取，与可见内容一致。
  const specsText = [
    product.seriesName,
    product.materialName || product.material,
    product.installationMethodName || product.installationMethod,
  ]
    .map((v) => (v || '').trim())
    .filter((v) => v !== '');
  const images = productImages(product);
  const productJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: productName,
    url: `${SITE_URL}/products/${product.id}`,
    sku: product.companyCode,
    description: specsText.length > 0 ? `${productName} — ${specsText.join(' · ')}` : productName,
    brand: { '@type': 'Brand', name: 'Klearvoy' },
    ...(images.length > 0 ? { image: images } : {}),
    ...(product.seriesName ? { category: product.seriesName } : {}),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(productJsonLd) }} />
      <ProductDetailClient product={product} relatedProducts={relatedProducts} />
    </>
  );
}
