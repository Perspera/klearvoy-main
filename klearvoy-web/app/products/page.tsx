import ProductsClient from './ProductsClient';
import type { ProductResponse } from '@/lib/api';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

async function getProducts(): Promise<{ products: ProductResponse[]; error?: string }> {
  try {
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

export default async function ProductsPage() {
  const { products, error } = await getProducts();

  return <ProductsClient products={products} fetchError={error} />;
}
