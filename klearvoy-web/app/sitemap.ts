import type { MetadataRoute } from 'next';
import { fetchApi } from '@/lib/server-api';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';

export const revalidate = 3600;

// OP-55：sitemap 改为异步——此前只有 7 个静态页，全部 /products/[id] 详情页可索引
// 却不在 sitemap 里。产品列表 size=500（与 /products SSR 同一上限）；后端不可达时
// 优雅降级为静态页列表，绝不让 sitemap 路由 500。
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = SITE_URL;
  const lastModified = new Date();

  // 静态页面
  const staticPages: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      lastModified,
      changeFrequency: 'weekly',
      priority: 1.0,
    },
    {
      url: `${baseUrl}/about`,
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/products`,
      lastModified,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/cases`,
      lastModified,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/news`,
      lastModified,
      changeFrequency: 'weekly',
      priority: 0.7,
    },
    {
      url: `${baseUrl}/contact`,
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/download`,
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: `${baseUrl}/privacy`,
      lastModified,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    // /login 与 /register 已移除：它们现在由各自的 layout 声明 robots noindex，
    // 而 sitemap 里同时出现"请收录"和"不要收录"是自相矛盾的信号。
  ];

  // 产品详情页（/products/[id]）。取数失败静默降级：只返回静态页。
  try {
    const res = await fetchApi('/api/products?page=0&size=500');
    if (res.ok) {
      const data: unknown = await res.json();
      const content = (data as { data?: { content?: { id?: number }[] } })?.data?.content;
      if (Array.isArray(content)) {
        const productPages: MetadataRoute.Sitemap = content
          .filter((p): p is { id: number } => typeof p?.id === 'number')
          .map((p) => ({
            url: `${baseUrl}/products/${p.id}`,
            lastModified,
            changeFrequency: 'weekly' as const,
            priority: 0.7,
          }));
        return [...staticPages, ...productPages];
      }
    }
  } catch {
    // 后端不可达（构建/启动早期、后端重启窗口）：sitemap 仍输出静态页
  }

  return staticPages;
}
