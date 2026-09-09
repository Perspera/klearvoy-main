import ProductsClient from './ProductsClient';
import type { ProductResponse } from '@/lib/api';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || '';

// 产品目录为低频变更数据：把后端响应放进 Next 数据缓存并做 5 分钟时间级重验证，
// 使 5 分钟内的访客请求不再重复向后端全量拉取；后台编辑产品后最多 5 分钟内可见。
// 注意 1：Next.js 16 默认不缓存 fetch，必须显式声明 next.revalidate 才会进缓存。
// 注意 2：根布局通过 cookies() 读取语言（i18n SSR），会使整个路由动态渲染
//   （构建产物中 /products 标记为 ƒ），因此这里是"数据层缓存"而非整页 ISR。
//   若将来需要整页静态化，需先把语言判定从根布局的 cookies() 移出。
const CATALOG_REVALIDATE_SECONDS = 300;

async function getProducts(): Promise<{ products: ProductResponse[]; error?: string }> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/products?page=0&size=500`, {
      next: { revalidate: CATALOG_REVALIDATE_SECONDS },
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
