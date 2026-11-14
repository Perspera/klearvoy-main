import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import Image from 'next/image';
import { JsonLdScript } from '@/components/JsonLd';
import Link from 'next/link';
import { OPEN_GRAPH_SHARED, TWITTER_SHARED } from '../../shared-metadata';
import { BADGE_STYLE } from '@/lib/design';
import { formatDate, isoDatePart } from '@/lib/format';
import { unoptimizeImage } from '@/lib/image-optimization';
import { resolveLang, type SupportedLang } from '@/lib/lang';
import { dictFor } from '@/lib/locale-dict';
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
 * 页面在上方没有任何段级 `loading.tsx`：那会形成 Suspense 边界、让 shell 先以 200 flush，
 * 于是下面的 `notFound()` 改不动状态码（软 404，OP-86 踩过）。本段下不要再加。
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
 * 失败与"不存在"在这里**合流**为 `null`：后端的 404 与网络故障都走 `notFound()`。
 * 这与列表页的策略不同（列表页把失败与空分开，因为那里可以给"重试"按钮）；
 * 详情页没有"重试"的落点，且后端不可达时本来也没有可展示的内容。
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
 * 而 canonical 只指其中一条 —— 等于自己造重复内容。这里直接判形状，不合法就 404。
 */
function parseId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return id > 0 ? id : null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = parseId((await params).id);
  if (id === null) return {};

  const article = await getArticle(id);
  if (!article) return {};

  const lang = await currentLang();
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
  const id = parseId((await params).id);
  if (id === null) notFound();

  const [article, lang] = await Promise.all([getArticle(id), currentLang()]);
  if (!article) notFound();

  const dict = dictFor(lang);
  const title = articleTitle(article, lang);
  const summary = articleSummary(article, lang);
  const body = articleBody(article, lang);
  const hasImage = articleHasImage(article);
  const published = articleDateValue(article);
  const publishedDay = isoDatePart(published);
  const category = articleCategory(article);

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

      <div className="min-h-dvh bg-[var(--surface)]">
        <section className="bg-white">
          <div className="mx-auto max-w-4xl px-6 lg:px-8">
            {/* Breadcrumb — 与上面的 BreadcrumbList JSON-LD 一一对应 */}
            <nav aria-label={dict.a11y.breadcrumb} className="py-6 text-body-sm text-zinc-600">
              <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <li>
                  <Link href="/" className="transition-colors hover:text-ink">{dict.nav.home}</Link>
                </li>
                <li aria-hidden="true" className="text-zinc-300">/</li>
                <li>
                  <Link href="/news" className="transition-colors hover:text-ink">{dict.nav.news}</Link>
                </li>
                <li aria-hidden="true" className="text-zinc-300">/</li>
                <li aria-current="page" className="text-ink">{title}</li>
              </ol>
            </nav>

            <article className="pb-16">
              <header className="pb-8">
                <div className="mb-4 flex flex-wrap items-center gap-3">
                  {categoryName && (
                    <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${BADGE_STYLE}`}>
                      {categoryName}
                    </span>
                  )}
                  {published && (
                    /* suppressHydrationWarning：Node 与浏览器可能带不同版本的 ICU/CLDR 数据，
                       月份写法在极端情况下会差一个字符（与列表页同一处理）。 */
                    <time dateTime={publishedDay ?? undefined} suppressHydrationWarning className="text-sm text-zinc-500">
                      {formatDate(published, lang)}
                    </time>
                  )}
                </div>
                <span aria-hidden="true" className="mb-4 block h-[3px] w-9 rounded-full bg-accent" />
                <h1 className="text-h2 text-ink md:text-h2-lg">{title}</h1>
                {summary && <p className="mt-6 text-body leading-relaxed text-zinc-600">{summary}</p>}
              </header>

              {hasImage && (
                <div className="relative mb-10 h-64 overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] md:h-96">
                  <Image
                    src={article.image as string}
                    alt={title}
                    fill
                    className="object-cover"
                    sizes="(min-width: 1024px) 896px, 100vw"
                    quality={85}
                    /* 远程内容图是否跳过优化，走 lib/image-optimization 的单一开关（OP-67）。
                       域名不在 remotePatterns 里时，优化路径会在 SSR 直接失败。 */
                    unoptimized={unoptimizeImage(article.image as string)}
                  />
                </div>
              )}

              {body && <div className="whitespace-pre-line text-body leading-relaxed text-zinc-600">{body}</div>}

              <footer className="mt-12 flex flex-col-reverse gap-3 border-t border-[var(--border-soft)] pt-8 sm:flex-row sm:items-center sm:justify-between">
                <Link href="/news" className="btn-secondary">{dict.news.backToList}</Link>
                {/* type=project 让联系表单把"咨询类型"预选为产品咨询，与案例详情页同一口径。
                    正文里带上标题与文章 URL，否则销售不知道访客在看哪一篇。 */}
                <Link
                  href={`/contact?type=project&subject=${encodeURIComponent(dict.contact.subjects.inquiry)}&message=${encodeURIComponent(
                    dict.news.inquireMessage.replace('{{name}}', `${title} (${SITE_URL}${newsDetailPath(id)})`)
                  )}`}
                  className="btn-primary">
                  {dict.news.inquire}
                </Link>
              </footer>
            </article>
          </div>
        </section>
      </div>
    </>
  );
}
