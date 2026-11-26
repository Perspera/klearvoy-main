import { cache } from 'react';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { JsonLdScript } from '@/components/JsonLd';
import ArticleFrame from '@/components/content/ArticleFrame';
import ArticleMissing from '@/components/content/ArticleMissing';
import { OPEN_GRAPH_SHARED, TWITTER_SHARED } from '../../shared-metadata';
import { formatDate, isoDatePart } from '@/lib/format';
import { resolveLang, type SupportedLang } from '@/lib/lang';
import { dictFor } from '@/lib/locale-dict';
import { buildNewsApiPath } from '@/lib/news-query';
import { fetchApi } from '@/lib/server-api';
import {
  articleBody,
  articleCategory,
  articleDateValue,
  articleHasImage,
  articleSummary,
  articleTitle,
  categoryLabel,
  newsDetailPath,
  type NewsArticle,
} from '@/lib/news';

/**
 * 新闻详情页 `/news/<id>`（OP-09 的前端半边）。
 *
 * 为什么是**纯服务端组件**（没有客户端子组件）：这一页没有任何交互，整页都是内容。
 * 做成服务端组件有两个实打实的收益：
 * 1. 正文零客户端 JS，首屏 HTML 就是全文（内容页的 SEO 价值就在这里）；
 * 2. 可见面包屑与 BreadcrumbList 里的名字**出自同一个 `dict` 对象**，
 *    不可能出现"页面写着中文、结构化数据写着英文"这种只有爬虫看得见的偏差。
 *
 * 找不到文章、未发布或取数失败时渲染「暂无」空态，不走 notFound()。
 * 本段下不要加 `loading.tsx`：段级骨架会罩住列表页和详情页。
 */

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';
const ORG_NAME = 'Klearvoy Hardware';

async function currentLang(): Promise<SupportedLang> {
  const store = await cookies();
  return resolveLang(store.get('language')?.value);
}

/**
 * 取单条新闻。
 *
 * `cache()` 让 `generateMetadata` 与页面正文共用同一次请求 —— 否则每个详情页会平白多打一次接口
 * （与 `app/products/[id]/page.tsx` 同一口径）。
 *
 * 失败与"不存在"在这里**合流**为 `null`，页面改渲染「暂无」空态，不走 notFound()。
 */
const getArticle = cache(async function getArticle(id: number): Promise<NewsArticle | null> {
  try {
    const res = await fetchApi(`/api/public/news/${id}`);
    if (!res.ok) return null;
    const json = await res.json();
    if (json.success && json.data) return json.data as NewsArticle;
    return null;
  } catch {
    return null;
  }
});

/**
 * 路径参数只接受**非零十进制整数**。
 *
 * 不用 `isNaN(Number(id))`：那会放行 `1.5`、`1e3`、` 1 ` 这些形式，它们都会被当作有效 id
 * 去请求后端（后端对 `1.5` 返回 400），于是同一个内容在多条不同 URL 上都能打开，
 * 而 canonical 只指其中一条。形状不合法时不请求后端，直接显示「暂无」。
 */
function parseId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return id > 0 ? id : null;
}

/** 同分类的其他已发布新闻。取数失败当成没有，详情页本身仍然渲染。 */
async function relatedNews(
  current: NewsArticle,
  lang: SupportedLang,
): Promise<{ href: string; label: string }[]> {
  try {
    const category = articleCategory(current);
    const res = await fetchApi(buildNewsApiPath({ page: 1, category: category || null }));
    if (!res.ok) return [];
    const json = await res.json();
    const content =
      json?.success && Array.isArray(json.data?.content) ? (json.data.content as NewsArticle[]) : [];
    return content
      .filter((row) => row.id !== current.id)
      .map((row) => ({ href: newsDetailPath(row.id), label: articleTitle(row, lang) }))
      .filter((row) => row.label.trim() !== '')
      .slice(0, 3);
  } catch {
    return [];
  }
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const lang = await currentLang();
  const missing = {
    title: dictFor(lang).news.missingTitle,
    robots: { index: false, follow: true },
  };
  const id = parseId((await params).id);
  if (id === null) return missing;

  const article = await getArticle(id);
  if (!article) return missing;
  const title = articleTitle(article, lang);
  const summary = articleSummary(article, lang);
  const description = summary || articleBody(article, lang).slice(0, 160);
  const published = articleDateValue(article);

  return {
    title,
    description,
    alternates: { canonical: newsDetailPath(id) },
    openGraph: {
      ...OPEN_GRAPH_SHARED,
      // 文章用 article 而不是 website；publishedTime 让分享卡片带上时间。
      // 注意 images 必须跟着一起给：Next 的 metadata 是**整块替换**，
      // 只写 title/description 会让 OG 图静默消失（见 shared-metadata.ts 的注释）。
      // 文章自带配图时优先用它（分享出去才像一条新闻），没有才退回站级卡片图。
      type: 'article',
      url: `${SITE_URL}${newsDetailPath(id)}`,
      title,
      description,
      ...(published ? { publishedTime: published } : {}),
      ...(articleHasImage(article)
        ? { images: [{ url: article.image as string, alt: title }] }
        : {}),
    },
    // twitter 与 openGraph 一样是整体替换：不写这块，分享到 X 会沿用首页文案。
    twitter: {
      ...TWITTER_SHARED,
      title,
      description,
      ...(articleHasImage(article) ? { images: [article.image as string] } : {}),
    },
  };
}

export default async function NewsDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id: rawId }, lang] = await Promise.all([params, currentLang()]);
  const id = parseId(rawId);
  const dict = dictFor(lang);
  const article = id === null ? null : await getArticle(id);
  if (id === null || !article) {
    return (
      <ArticleMissing
        breadcrumbLabel={dict.a11y.breadcrumb}
        crumbs={[
          { href: '/', label: dict.nav.home },
          { href: '/news', label: dict.nav.news },
          { label: dict.news.missingTitle },
        ]}
        title={dict.news.missingTitle}
        hint={dict.news.missingHint}
        contactLabel={dict.news.contactUs}
        productsLabel={dict.cases.browseProducts}
      />
    );
  }
  const title = articleTitle(article, lang);
  const summary = articleSummary(article, lang);
  const body = articleBody(article, lang);
  const hasImage = articleHasImage(article);
  const published = articleDateValue(article);
  const publishedDay = isoDatePart(published);
  const category = articleCategory(article);
  const siblings = await relatedNews(article, lang);
  const summaryText = summary.trim();
  const bodyText = body.trim();

  /**
   * 分类标签。`categoryLabel` 需要"查表函数"而不是表本身（它要处理 i18next
   * "key 不存在就返回 key"的行为），所以这里把 dict 里的分类表包成查表函数。
   */
  const categoryName = category
    ? categoryLabel(category, (key) => dict.news.categories[key.slice('news.categories.'.length)] ?? key)
    : '';

  // 面包屑：与页面上真实可见的那条一一对应（Home / News / 文章标题）。
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: dict.nav.home, item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: dict.nav.news, item: `${SITE_URL}/news` },
      { '@type': 'ListItem', position: 3, name: title, item: `${SITE_URL}${newsDetailPath(id)}` },
    ],
  };

  /**
   * Article 结构化数据。
   *
   * 列表页**刻意不输出**它（那是 CollectionPage），每篇文章的 Article 由本页各自输出 ——
   * 这正是此前做不了的原因：Article 缺 `url`/`mainEntityOfPage` 属于无效结构化数据，
   * 而文章当时没有独立 URL（只有弹窗）。OP-09 补上单条接口后这个前置条件才满足。
   *
   * `author`/`publisher` 都写机构名：新闻是公司发布的，没有"作者"这一维度；
   * 编造一个人名比留空更糟。
   */
  const articleJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: title,
    description: summary || body.slice(0, 160),
    url: `${SITE_URL}${newsDetailPath(id)}`,
    mainEntityOfPage: { '@type': 'WebPage', '@id': `${SITE_URL}${newsDetailPath(id)}` },
    ...(publishedDay ? { datePublished: publishedDay } : {}),
    ...(article.updatedAt ? { dateModified: article.updatedAt } : {}),
    ...(hasImage ? { image: [article.image as string] } : {}),
    ...(categoryName ? { articleSection: categoryName } : {}),
    author: { '@type': 'Organization', name: ORG_NAME },
    publisher: { '@type': 'Organization', name: ORG_NAME },
    inLanguage: lang,
  };

  return (
    <>
      <JsonLdScript data={breadcrumbJsonLd} />
      <JsonLdScript data={articleJsonLd} />

      <ArticleFrame
        breadcrumbLabel={dict.a11y.breadcrumb}
        crumbs={[
          { href: '/', label: dict.nav.home },
          { href: '/news', label: dict.nav.news },
          { label: title },
        ]}
        badge={categoryName || undefined}
        dateLabel={published ? formatDate(published, lang) : undefined}
        dateTime={publishedDay ?? undefined}
        title={title}
        lede={summaryText && summaryText !== bodyText ? summaryText : undefined}
        image={hasImage ? { src: article.image as string, alt: title } : null}
        body={bodyText || undefined}
        relatedTitle={siblings.length > 0 ? dict.news.relatedTitle : dict.news.continueTitle}
        related={
          siblings.length > 0
            ? siblings
            : [
                { href: '/products', label: dict.cases.browseProducts },
                { href: '/contact', label: dict.news.contactUs },
              ]
        }
        back={{ href: '/news', label: dict.news.backToList }}
        primary={{
          // type=project 让联系表单把「咨询类型」预选为产品咨询。
          // 正文带上标题与文章 URL，否则销售不知道访客在看哪一篇。
          href: `/contact?type=project&subject=${encodeURIComponent(dict.contact.subjects.inquiry)}&message=${encodeURIComponent(
            dict.news.inquireMessage.replace('{{name}}', `${title} (${SITE_URL}${newsDetailPath(id)})`),
          )}`,
          label: dict.news.inquire,
        }}
      />
    </>
  );
}
