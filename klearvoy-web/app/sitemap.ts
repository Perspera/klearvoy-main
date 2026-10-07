import type { MetadataRoute } from 'next';
import { caseDetailPath } from '@/lib/cases';
import { seriesKeyFromGroup } from '@/lib/catalog';
import { newsDetailPath } from '@/lib/news';
import { fetchApi } from '@/lib/server-api';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';

/**
 * 系列字典项里"生成 URL 键"用到的字段（契约 `SeriesResponse`）。
 *
 * ⚠️ 只声明**取值会碰到的字段**，且**不含**已随 B11 迁走的扁平 `name`：系列名现在在
 * `translations`（一行一语言）。键的算法收敛到 `seriesKeyFromGroup` 一处（slug 优先、
 * 缺失回退中文名）——就地再拼一遍 `slug || name` 就是第二个"改一边忘一边"的漂移源，
 * 而写错的症状是 sitemap 里少一批系列页（**不报错**）。
 */
type SeriesKeySource = {
  slug?: string | null;
  translations?: Record<string, { name?: string | null; reviewStatus?: string | null }>;
};

export const revalidate = 3600;

/**
 * 语言口径（OP-23）：**sitemap 里只出现一套 URL，且不含 `alternates.languages`（hreflang）**。
 *
 * 原因：站点不存在 `/en`、`/zh` 这类语言路由——语言是客户端 cookie 切换的，同一个 URL
 * 会按访客的 cookie 返回不同语言。爬虫不带 cookie，`lib/lang.ts` 的 `DEFAULT_LANG = 'en'`
 * 决定了它们永远拿到英文页面。给一个"只有一套 URL"的站点声明 hreflang 等于告诉搜索引擎
 * 去抓根本不存在的路径，只会污染索引。
 *
 * 要让 9 种语言可被单独收录，需要 `/[lang]/` 真实路由 + hreflang + 各自 canonical（OP-38），
 * 属改动全部现有路由的独立工程。**口径守卫在 `lib/seo.test.ts`。**
 */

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

  // 产品详情页（/products/[id]）与系列落地页（/series/<key>，OP-24）都是动态条目。
  // 两者**各自**静默降级：某一类取不到时另一类照常输出，且绝不让 sitemap 路由 500
  // （后端重启窗口里爬虫仍能拿到静态页列表）。
  const dynamicPages: MetadataRoute.Sitemap = [];

  try {
    const res = await fetchApi('/api/products?page=0&size=500');
    if (res.ok) {
      const data: unknown = await res.json();
      const content = (data as { data?: { content?: { id?: number }[] } })?.data?.content;
      if (Array.isArray(content)) {
        dynamicPages.push(
          ...content
            .filter((p): p is { id: number } => typeof p?.id === 'number')
            .map((p) => ({
              url: `${baseUrl}/products/${p.id}`,
              lastModified,
              changeFrequency: 'weekly' as const,
              priority: 0.7,
            }))
        );
      }
    }
  } catch {
    // 后端不可达（构建/启动早期、后端重启窗口）：sitemap 仍输出静态页
  }

  // 系列落地页（OP-24）：只收录**有 URL 键**的系列，键优先 slug（各语言一致），
  // 旧数据没有 slug 时回退中文名 —— 那种 URL 是带百分号编码的中文，能收录但不美观；
  // 后台补齐 slug 后这里会自动变成干净路径，不需要改代码。
  try {
    const res = await fetchApi('/api/series');
    if (res.ok) {
      const data: unknown = await res.json();
      const list = (data as { data?: SeriesKeySource[] })?.data;
      if (Array.isArray(list)) {
        dynamicPages.push(
          ...list
            // 键优先 slug（各语言一致），旧数据没有 slug 时回退中文名（`seriesKeyFromGroup` 口径）。
            .map((s) => seriesKeyFromGroup(s))
            .filter((key) => key !== '')
            .map((key) => ({
              url: `${baseUrl}/series/${encodeURIComponent(key)}`,
              lastModified,
              changeFrequency: 'weekly' as const,
              priority: 0.7,
            }))
        );
      }
    }
  } catch {
    // 同上：系列字典不可达时只是少几个条目，静态页与产品页照常输出
  }

  // 新闻与案例详情页（OP-09）：这两个公开单条接口落地之前，文章与案例没有独立 URL，
  // 只能靠弹窗展示，因此**从来没进过 sitemap** —— 它们是本站唯一一类"内容不少、却
  // 完全不可被单独收录"的页面。现在补上。
  //
  // 用 `newsDetailPath` / `caseDetailPath` 而不是就地拼字符串：路径口径只能有一处，
  // 拼错了 sitemap 会交出一批 404 的 URL，而这件事**不会有任何报错**。
  //
  // ⚠️ **B13 起这两个端点返回 Spring `Page`（此前是裸数组）**：只取第一页会**静默丢掉**
  // 其余详情页的 URL —— sitemap 少收几条不会报错，只会让那些页面从搜索引擎消失。
  // 所以这里必须显式翻页，并把 `size` 拉满（后端 `QueryGuard.MAX_SIZE = 500`）。
  // 上限 `MAX_PAGES` 是防空转：后端若返回异常的 `totalPages`，没有它就会死循环。
  const MAX_PAGES = 40;
  async function fetchAllPages<T>(path: string, size = 500): Promise<T[]> {
    const out: T[] = [];
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const res = await fetchApi(`${path}?page=${page}&size=${size}`);
      if (!res.ok) break;
      const data: unknown = await res.json();
      const content = (data as { data?: { content?: T[] } })?.data?.content;
      if (!Array.isArray(content) || content.length === 0) break;
      out.push(...content);
      // 不满一页 = 已经是最后一页，不必再多打一次请求。
      if (content.length < size) break;
    }
    return out;
  }

  for (const [path, buildPath, priority] of [
    ['/api/public/news', newsDetailPath, 0.6],
    ['/api/public/cases', caseDetailPath, 0.7],
  ] as const) {
    try {
      const list = await fetchAllPages<{ id?: number }>(path);
      dynamicPages.push(
        ...list
          .filter((row): row is { id: number } => typeof row?.id === 'number' && row.id > 0)
          .map((row) => ({
            url: `${baseUrl}${buildPath(row.id)}`,
            lastModified,
            changeFrequency: 'weekly' as const,
            priority,
          }))
      );
    } catch {
      // 各自独立降级：新闻取不到时案例照常输出，且绝不让 sitemap 路由 500
    }
  }

  return [...staticPages, ...dynamicPages];
}
