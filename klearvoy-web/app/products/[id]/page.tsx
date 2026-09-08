import { notFound } from 'next/navigation';
import ProductDetailClient from './ProductDetailClient';
import type { ProductResponse } from '@/lib/api';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || '';

// 产品详情与相关产品目录做 5 分钟时间级重验证（ISR），避免每个访客都向后端全量拉取；
// 后台编辑产品后最多 5 分钟内可见。
const CATALOG_REVALIDATE_SECONDS = 300;

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, {
      next: { revalidate: CATALOG_REVALIDATE_SECONDS },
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
      next: { revalidate: CATALOG_REVALIDATE_SECONDS },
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

  return (
    <ProductDetailClient product={product} relatedProducts={relatedProducts} />
  );
}
