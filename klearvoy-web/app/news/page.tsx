import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import NewsClient from './NewsClient';
import { OPEN_GRAPH_SHARED, TWITTER_SHARED } from '../shared-metadata';
import { resolveLang, type SupportedLang } from '@/lib/lang';
import { dictFor } from '@/lib/locale-dict';
import { isoDatePart } from '@/lib/format';
import { fetchApi } from '@/lib/server-api';
import { articleDateValue, articleHasImage, articleTitle, newsDetailPath, type NewsArticle } from '@/lib/news';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';

/** 按 cookie 语言取服务端文案。Next 16 的 cookies() 是异步的。 */
async function currentLang(): Promise<SupportedLang> {
  const store = await cookies();
  return resolveLang(store.get('language')?.value);
}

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

/**
 * 新闻列表取数。
 *
 * 为什么放在服务端：此前整页是客户端组件、在 useEffect 里取数，于是**首屏 HTML 里只有
 * 一个 spinner**（实测 `http://localhost:3000/news` 的 SSR 输出含 `animate-spin`、
 * 不含任何文章标题）。对"新闻动态"这种纯内容页、且 sitemap 里标了 `priority: 0.7`
 * 的页面，等于把可索引正文全部留在了客户端。
 *
 * 与 /products、/cases 保持同一口径：`cache:'no-store'`，让"后台发新闻 → 前台立即生效"。
 * 新闻量级小，没有引入缓存的必要（触发条件：文章数 > 50，或后端 P95 变慢）。
 *
 * 失败时不抛异常：返回空数组 + 失败标记，由客户端渲染错误态并提供原地重试 ——
 * 与 /products、/cases 的降级策略一致。
 */
async function getNews(): Promise<{ articles: NewsArticle[]; failed: boolean }> {
  try {
    const res = await fetchApi('/api/public/news');
    if (!res.ok) return { articles: [], failed: true };
    const json = await res.json();
    if (json.success && Array.isArray(json.data)) {
      return { articles: json.data as NewsArticle[], failed: false };
    }
    return { articles: [], failed: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch news';
    console.error('Failed to fetch news:', message);
    return { articles: [], failed: true };
  }
}

export default async function NewsPage() {
  // 语言与取数并行：两者互不依赖，串行会白等一个来回。
  const [{ articles, failed }, lang] = await Promise.all([getNews(), currentLang()]);
  const dict = dictFor(lang);

  // 结构化数据：与页面可见内容一一对应。
  // - 面包屑：本页没有可见面包屑，因此**不输出** BreadcrumbList（与 app/layout.tsx 里
  //   "BreadcrumbList 由具体页面按各自真实可见的面包屑输出"的既定口径一致）。
  // - Article：本页**不输出**（它是列表页，不是文章）。每篇文章的 Article 由
  //   /news/<id> 详情页各自输出 —— OP-09 之后文章有了独立 URL，
  //   Article 缺 url/mainEntityOfPage 属于无效结构化数据，这条前置条件已满足。
  // - CollectionPage + ItemList：只有真的取到文章时才输出 —— 空列表上声明 ItemList
  //   等于告诉搜索引擎"这里有一个列表"，而页面上只有空态。
  //   条目带 `url`：列表卡片现在就链到详情页，不写 url 等于让爬虫自己猜。
  const collectionJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: dict.news.title,
    description: dict.news.heroSubtitle,
    url: `${SITE_URL}/news`,
    ...(articles.length > 0
      ? {
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: articles.length,
            itemListElement: articles.map((article, i) => {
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
      <NewsClient initialArticles={articles} initialError={failed} />
    </>
  );
}
