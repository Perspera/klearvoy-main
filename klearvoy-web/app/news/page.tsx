import type { Metadata } from 'next';
import { Suspense } from 'react';
import { cookies } from 'next/headers';
import NewsClient, { type NewsArticle } from './NewsClient';
import NewsSkeleton from './NewsSkeleton';
import { OPEN_GRAPH_SHARED, TWITTER_SHARED } from '../shared-metadata';
import { resolveLang, type SupportedLang } from '@/lib/lang';
import { dictFor } from '@/lib/locale-dict';
import { isoDatePart } from '@/lib/format';
import { fetchApi } from '@/lib/server-api';
import {
  articleDateValue,
  articleHasImage,
  articleTitle,
  categoryKeys,
  newsDetailPath,
} from '@/lib/news';
import { buildNewsApiPath, parseNewsQuery, type NewsQuery } from '@/lib/news-query';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';

/** 按 cookie 语言取服务端文案。Next 16 的 cookies() 是异步的。 */
async function currentLang(): Promise<SupportedLang> {
  const store = await cookies();
  return resolveLang(store.get('language')?.value);
}

// canonical **刻意不按 page 生成 per-page canonical**：`/news?page=2` 与 `/news` 是同一份内容的
// 分页，各自声明自指 canonical 会让爬虫把它们当成互相竞争的重复内容。分页统一 canonical 到 `/news`。
export async function generateMetadata(): Promise<Metadata> {
  const t = dictFor(await currentLang()).news;
  return {
    title: t.title,
    description: t.heroSubtitle,
    alternates: { canonical: '/news' },
    openGraph: {
      ...OPEN_GRAPH_SHARED,
      url: `${SITE_URL}/news`,
      title: t.title,
      description: t.heroSubtitle,
    },
    // twitter 与 openGraph 一样是整体替换：不写这块，分享到 X 会沿用首页文案。
    twitter: {
      ...TWITTER_SHARED,
      title: t.title,
      description: t.heroSubtitle,
    },
  };
}

/** 取一个公开端点并解出 `data`（信封里的 `success` 为真）；失败返回 null。 */
async function fetchJson(path: string): Promise<unknown> {
  try {
    const res = await fetchApi(path);
    if (!res.ok) return null;
    const json = await res.json();
    return json?.success ? json.data : null;
  } catch {
    return null;
  }
}

interface NewsPageData {
  articles: NewsArticle[];
  totalElements: number;
  totalPages: number;
  /** 当前页码（**1 起**；后端回显的 0 起 index 已在此 +1）。 */
  page: number;
  /** 已采用的分类代码。 */
  activeCategory: string | null;
  /** 筛选条的分类清单（固定清单 + 服务端去重值）。 */
  categoryOptions: string[];
  error?: string;
}

/**
 * 服务端取数（B13：由"全量拉取 + 客户端筛选 + 加载更多"改为**服务端分页 + 筛选下推**）。
 *
 * 与 `/products`、`/cases` 同一口径：URL 是唯一状态源，筛选与分页下推到 DB，
 * 首屏 HTML 就是筛选后的结果（可索引、无内容跳动）。`cache:'no-store'` 保持不变
 * （后台发新闻 → 前台立即生效）。
 *
 * 失败不抛异常：返回空列表 + 失败标记，由客户端渲染错误态并提供原地重试。
 */
async function getNewsPageData(query: NewsQuery): Promise<NewsPageData> {
  // 筛选项与列表**并行**取：互不依赖，串行会白等一个 RTT。
  // 筛选项是**弱依赖**：后端抖动时退化成空清单（只剩固定清单），而不是把页面拖崩。
  const [categoriesData, listData] = await Promise.all([
    fetchJson('/api/public/news/categories'),
    fetchJson(buildNewsApiPath({ page: query.page, category: query.category })),
  ]);

  const categoryOptions = categoryKeys(
    Array.isArray(categoriesData) ? (categoriesData as string[]) : []
  );
  const empty: NewsPageData = {
    articles: [],
    totalElements: 0,
    totalPages: 0,
    page: query.page,
    activeCategory: query.category,
    categoryOptions,
  };

  if (!listData || !Array.isArray((listData as { content?: unknown }).content)) {
    return { ...empty, error: 'Unexpected API response format' };
  }

  const pageData = listData as {
    content: NewsArticle[];
    totalElements?: number;
    totalPages?: number;
    number?: number;
  };
  return {
    articles: pageData.content,
    totalElements:
      typeof pageData.totalElements === 'number' ? pageData.totalElements : pageData.content.length,
    totalPages: typeof pageData.totalPages === 'number' ? pageData.totalPages : 1,
    // 后端 `number` 是 0 起 index；前端 URL 与展示统一 1 起 → 这里 +1。
    page: typeof pageData.number === 'number' ? pageData.number + 1 : query.page,
    activeCategory: query.category,
    categoryOptions,
  };
}

/**
 * 列表页的数据部分。
 *
 * **为什么把它单独拆出来放进页面内的 `<Suspense>`**（同 `/products`、`/cases`，OP-86）：
 * 服务端要等后端取数才吐 HTML，期间不能白屏；而骨架若放在**段级** `loading.tsx` 里，
 * 那道边界会被所有子路由继承，`/news/[id]` 的 `notFound()` 就改不动状态码（软 404）。
 */
async function NewsContent({ query }: { query: NewsQuery }) {
  const [data, lang] = await Promise.all([getNewsPageData(query), currentLang()]);
  const dict = dictFor(lang);

  // 结构化数据：与页面**可见内容**一一对应（分页后只有当前页的条目）。
  // - Article：本页**不输出**（它是列表页，不是文章）；每篇的 Article 由详情页各自输出。
  // - CollectionPage + ItemList：只有真的取到文章时才输出 —— 空列表上声明 ItemList
  //   等于告诉搜索引擎"这里有一个列表"，而页面上只有空态。
  const collectionJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: dict.news.title,
    description: dict.news.heroSubtitle,
    url: `${SITE_URL}/news`,
    ...(data.articles.length > 0
      ? {
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: data.articles.length,
            itemListElement: data.articles.map((article, i) => {
              const published = isoDatePart(articleDateValue(article));
              return {
                '@type': 'ListItem',
                position: i + 1,
                name: articleTitle(article, lang),
                url: `${SITE_URL}${newsDetailPath(article.id)}`,
                ...(articleHasImage(article) ? { image: article.image as string } : {}),
                ...(published ? { datePublished: published } : {}),
              };
            }),
          },
        }
      : {}),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionJsonLd) }} />
      <NewsClient
        articles={data.articles}
        totalElements={data.totalElements}
        totalPages={data.totalPages}
        page={data.page}
        activeCategory={data.activeCategory}
        categoryOptions={data.categoryOptions}
        fetchError={data.error}
      />
    </>
  );
}

export default async function NewsPage({
  searchParams,
}: {
  // Next 16：searchParams 是 Promise，必须 await。
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  // URL 是**唯一状态源**：解析一次，交给取数子组件。交互（筛选/翻页）走真实导航
  // （`router.push`）改写 URL → 触发服务端重新取数 → 前进/后退天然可用。
  const query = parseNewsQuery(params);

  return (
    <Suspense fallback={<NewsSkeleton />}>
      <NewsContent query={query} />
    </Suspense>
  );
}
