import { cache } from 'react';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { JsonLdScript } from '@/components/JsonLd';
import ArticleFrame from '@/components/content/ArticleFrame';
import ArticleMissing from '@/components/content/ArticleMissing';
import { OPEN_GRAPH_SHARED, TWITTER_SHARED } from '../../shared-metadata';
import {
  caseDescription,
  caseDetailPath,
  caseHasImage,
  caseSector,
  caseTitle,
  sectorLabel,
  type CaseProject,
} from '@/lib/cases';
import { buildCasesApiPath } from '@/lib/cases-query';
import { formatDate, isoDatePart } from '@/lib/format';
import { resolveLang, type SupportedLang } from '@/lib/lang';
import { dictFor } from '@/lib/locale-dict';
import { fetchApi } from '@/lib/server-api';

/**
 * 案例详情页 `/cases/<id>`（OP-09 的前端半边）。
 *
 * 为什么是**纯服务端组件**：这一页没有交互，整页都是内容。收益有两条 ——
 * 正文零客户端 JS、首屏 HTML 即全文；以及可见面包屑与 BreadcrumbList 的名字
 * **出自同一个 `dict` 对象**，不可能出现"页面写一种语言、结构化数据写另一种"的偏差。
 *
 * 找不到案例、未发布或取数失败时渲染「暂无」空态，不走 notFound()。
 * 本段下不要加 `loading.tsx`：段级骨架会罩住列表页和详情页。
 */

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';
const ORG_NAME = 'Klearvoy Hardware';

async function currentLang(): Promise<SupportedLang> {
  const store = await cookies();
  return resolveLang(store.get('language')?.value);
}

/** 取单条案例。`cache()` 让 generateMetadata 与正文共用一次请求；失败与不存在合流为 null。 */
const getCase = cache(async function getCase(id: number): Promise<CaseProject | null> {
  try {
    const res = await fetchApi(`/api/public/cases/${id}`);
    if (!res.ok) return null;
    const json = await res.json();
    if (json.success && json.data) return json.data as CaseProject;
    return null;
  } catch {
    return null;
  }
});

/**
 * 路径参数只接受**非零十进制整数**。`isNaN(Number(id))` 会放行 `1.5` / `1e3` / ` 1 `，
 * 那些形式都能打开同一份内容，于是同一篇文章出现在多条 URL 上、而 canonical 只指一条。
 */
function parseId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return id > 0 ? id : null;
}

/** 同行业的其他已发布案例。取数失败当成没有，详情页本身仍然渲染。 */
async function relatedCases(
  current: CaseProject,
  lang: SupportedLang,
): Promise<{ href: string; label: string }[]> {
  try {
    const sector = caseSector(current);
    const res = await fetchApi(buildCasesApiPath({ page: 1, sector: sector || null }));
    if (!res.ok) return [];
    const json = await res.json();
    const content =
      json?.success && Array.isArray(json.data?.content) ? (json.data.content as CaseProject[]) : [];
    return content
      .filter((row) => row.id !== current.id)
      .map((row) => ({ href: caseDetailPath(row.id), label: caseTitle(row, lang) }))
      .filter((row) => row.label.trim() !== '')
      .slice(0, 3);
  } catch {
    return [];
  }
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const lang = await currentLang();
  const missing = {
    title: dictFor(lang).cases.missingTitle,
    robots: { index: false, follow: true },
  };
  const id = parseId((await params).id);
  if (id === null) return missing;

  const item = await getCase(id);
  if (!item) return missing;
  const title = caseTitle(item, lang);
  const description = caseDescription(item, lang) || title;

  return {
    title,
    description,
    alternates: { canonical: caseDetailPath(id) },
    openGraph: {
      ...OPEN_GRAPH_SHARED,
      type: 'article',
      url: `${SITE_URL}${caseDetailPath(id)}`,
      title,
      description,
      // images 必须跟着一起给：Next 的 metadata 是**整块替换**，
      // 只写 title/description 会让 OG 图静默消失（见 shared-metadata.ts 的注释）。
      ...(caseHasImage(item) ? { images: [{ url: item.image as string, alt: title }] } : {}),
    },
    // twitter 与 openGraph 一样是整体替换：不写这块，分享到 X 会沿用首页文案。
    twitter: {
      ...TWITTER_SHARED,
      title,
      description,
      ...(caseHasImage(item) ? { images: [item.image as string] } : {}),
    },
  };
}

export default async function CaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id: rawId }, lang] = await Promise.all([params, currentLang()]);
  const id = parseId(rawId);
  const dict = dictFor(lang);
  const item = id === null ? null : await getCase(id);
  if (id === null || !item) {
    return (
      <ArticleMissing
        breadcrumbLabel={dict.a11y.breadcrumb}
        crumbs={[
          { href: '/', label: dict.nav.home },
          { href: '/cases', label: dict.nav.cases },
          { label: dict.cases.missingTitle },
        ]}
        title={dict.cases.missingTitle}
        hint={dict.cases.missingHint}
        contactLabel={dict.cases.contactUs}
        productsLabel={dict.cases.browseProducts}
      />
    );
  }
  const title = caseTitle(item, lang);
  const description = caseDescription(item, lang);
  const hasImage = caseHasImage(item);
  const sector = caseSector(item);
  const publishedDay = isoDatePart(item.createdAt ?? null);
  const dateLabel = formatDate(item.createdAt, lang);
  const siblings = await relatedCases(item, lang);

  /** 行业标签：`sectorLabel` 要的是查表函数（它负责处理"key 不存在"的兜底）。 */
  const sectorName = sector
    ? sectorLabel(sector, (key) => dict.cases.sectors[key.slice('cases.sectors.'.length)] ?? key)
    : '';

  // 面包屑：与页面上真实可见的那条一一对应（Home / Cases / 案例标题）。
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: dict.nav.home, item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: dict.nav.cases, item: `${SITE_URL}/cases` },
      { '@type': 'ListItem', position: 3, name: title, item: `${SITE_URL}${caseDetailPath(id)}` },
    ],
  };

  /**
   * 结构化数据用 `Article` 而不是别的类型。
   *
   * 取舍：schema.org 里**没有** case-study 这个类型；`CreativeWork` 是它的泛化父类型，
   * 但泛化类型不参与任何富媒体结果，写了等于没写。案例详情页在形态上就是
   * "一个有标题、有日期、有正文的内容页"，`Article` 是搜索引擎真正会消费的那一个。
   *
   * `about` 放行业：行业是这篇内容的主题（不是"栏目"，所以不用 articleSection）。
   * `author`/`publisher` 都写机构名 —— 案例没有"作者"这一维度，编个人名比留空更糟。
   */
  const articleJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: title,
    description: description || title,
    url: `${SITE_URL}${caseDetailPath(id)}`,
    mainEntityOfPage: { '@type': 'WebPage', '@id': `${SITE_URL}${caseDetailPath(id)}` },
    ...(publishedDay ? { datePublished: publishedDay } : {}),
    ...(item.updatedAt ? { dateModified: item.updatedAt } : {}),
    ...(hasImage ? { image: [item.image as string] } : {}),
    ...(sectorName ? { about: { '@type': 'Thing', name: sectorName } } : {}),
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
          { href: '/cases', label: dict.nav.cases },
          { label: title },
        ]}
        badge={sectorName || undefined}
        dateLabel={dateLabel || undefined}
        dateTime={publishedDay ?? undefined}
        title={title}
        image={hasImage ? { src: item.image as string, alt: title } : null}
        body={description || undefined}
        relatedTitle={siblings.length > 0 ? dict.cases.relatedTitle : dict.cases.continueTitle}
        related={
          siblings.length > 0
            ? siblings
            : [
                { href: '/products', label: dict.cases.browseProducts },
                { href: '/contact', label: dict.cases.contactUs },
              ]
        }
        back={{ href: '/cases', label: dict.cases.backToList }}
        primary={{
          // type=project 让联系表单把「咨询类型」预选为产品咨询。
          // 正文带上案例名、行业与页面 URL，否则销售不知道访客在看什么。
          href: `/contact?type=project&subject=${encodeURIComponent(dict.contact.subjects.inquiry)}&message=${encodeURIComponent(
            dict.cases.inquireMessage
              .replace('{{name}}', `${title} (${SITE_URL}${caseDetailPath(id)})`)
              .replace('{{sector}}', sectorName),
          )}`,
          label: dict.cases.inquireSimilarProject,
        }}
      />
    </>
  );
}
