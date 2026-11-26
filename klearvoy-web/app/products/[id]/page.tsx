import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import ProductDetailClient from './ProductDetailClient';
import { JsonLdScript } from '@/components/JsonLd';
import { OPEN_GRAPH_SHARED, TWITTER_SHARED } from '../../shared-metadata';
import type { ProductResponse } from '@/lib/api';
import { productDescription, productDisplayName, productImages, productMaterialLabels, seriesLabelFromProduct } from '@/lib/catalog';
import { resolveLang } from '@/lib/lang';
import { dictFor } from '@/lib/locale-dict';
import { parseCompanyCodeParam, parseProductId } from '@/lib/product-route';
import { fetchApi } from '@/lib/server-api';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';

async function fetchJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetchApi(path);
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
  return fetchJson<ProductResponse>(`/api/products/${id}`);
});

const getProductByCode = cache(async function getProductByCode(code: string): Promise<ProductResponse | null> {
  return fetchJson<ProductResponse>(`/api/products/code/${encodeURIComponent(code)}`);
});

/**
 * 数字路径走主键；`FI.0166` 这类编码走 companyCode。
 * 两种都解析不到时返回 null，由页面 `notFound()`。canonical 仍用数字 id。
 */
async function resolveProduct(raw: string): Promise<ProductResponse | null> {
  const productId = parseProductId(raw);
  if (productId !== null) return getProduct(productId);
  const code = parseCompanyCodeParam(raw);
  if (code === null) return null;
  return getProductByCode(code);
}

// OP-71：此前拉 /api/products?size=500 全量再内存按 seriesId 过滤到 4 条——
// 产品超 500 条后同系列推荐会静默变少。后端已支持 ?seriesId= 分页查询，
// 这里只取同系列前 8 条，再排除当前产品，最终留 4 条。
async function getRelatedProducts(seriesId: number | null): Promise<ProductResponse[]> {
  if (seriesId == null) return [];
  try {
    const res = await fetchApi(`/api/products?seriesId=${seriesId}&page=0&size=8`);
    if (!res.ok) return [];
    const json = await res.json();
    if (json.success && json.data?.content && Array.isArray(json.data.content)) {
      return json.data.content as ProductResponse[];
    }
    return [];
  } catch {
    return [];
  }
}

// 产品详情页此前只能继承根布局的 title/description，canonical 同样指向首页。
// 这里补上按语言取的产品名与描述。B11 之后产品接口有了**可索引的正文描述**
// （descriptionCn/descriptionEn，V7 迁移），metadata 与 JSON-LD 都**优先取它**；
// 为空时保留旧的拼凑回退——旧数据没有描述，直接删旧逻辑会让现有页面 SEO 变差。
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const product = await resolveProduct(id);
  if (!product) return {};

  const lang = resolveLang((await cookies()).get('language')?.value);
  const dict = dictFor(lang);
  const productName = productDisplayName(product, lang);
  // 优先用产品自带的正文描述；没有时回退到"产品名 + 语言包的定制说明"（旧行为）。
  const description =
    productDescription(product, lang) || `${productName}. ${dict.productDetail.customizationDescription}`;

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
    // twitter 与 openGraph 一样是整体替换：不写这块，分享到 X 会沿用首页文案。
    twitter: {
      ...TWITTER_SHARED,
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
  const product = await resolveProduct(id);

  if (!product) {
    notFound();
  }

  // 获取同系列相关产品（OP-71：改为后端按 seriesId 分页查询，不再拉全量 500 条）。
  // `seriesId` 现在可空（2026 导入的产品无结构系列）→ 缺失时不查相关产品。
  const relatedProducts = (await getRelatedProducts(product.seriesId ?? null))
    .filter((p) => p.id !== product.id)
    .slice(0, 4);

  // 面包屑结构化数据：与页面实际可见的面包屑（ProductDetailClient 顶部 Home / Products / 产品名）
  // 一一对应。服务端按 cookie 语言取同名文案，避免与可见文案不一致。
  const lang = resolveLang((await cookies()).get('language')?.value);
  const dict = dictFor(lang);
  const productName = productDisplayName(product, lang);
  // 系列名已迁到翻译表（seriesTranslations）：本地化取值与卡片/chip 同一口径（seriesLabelFromProduct）。
  const seriesName = seriesLabelFromProduct(product, lang);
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
  // 材质优先用结构化的 `materials`（复合材质拆分后的本地化名），回退遗留扁平列。
  const materialName =
    productMaterialLabels(product, lang).join(' · ') || product.materialName || product.material;
  const specsText = [
    seriesName,
    materialName,
    product.installationMethodName || product.installationMethod,
  ]
    .map((v) => (v || '').trim())
    .filter((v) => v !== '');
  const images = productImages(product);
  // B11：JSON-LD 的 description 优先用产品自带的正文描述；为空时回退到旧的规格拼接。
  const jsonLdDescription =
    productDescription(product, lang) ||
    (specsText.length > 0 ? `${productName} — ${specsText.join(' · ')}` : productName);
  const productJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: productName,
    url: `${SITE_URL}/products/${product.id}`,
    sku: product.companyCode,
    description: jsonLdDescription,
    brand: { '@type': 'Brand', name: 'Klearvoy' },
    ...(images.length > 0 ? { image: images } : {}),
    ...(seriesName ? { category: seriesName } : {}),
  };

  return (
    <>
      <JsonLdScript data={breadcrumbJsonLd} />
      <JsonLdScript data={productJsonLd} />
      <ProductDetailClient product={product} relatedProducts={relatedProducts} />
    </>
  );
}
