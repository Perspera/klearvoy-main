import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import Image from 'next/image';
import { JsonLdScript } from '@/components/JsonLd';
import Link from 'next/link';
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
import { BADGE_STYLE } from '@/lib/design';
import { isoDatePart } from '@/lib/format';
import { unoptimizeImage } from '@/lib/image-optimization';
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
 * 页面在上方没有任何段级 `loading.tsx`：那会形成 Suspense 边界、让 shell 先以 200 flush，
 * 于是下面的 `notFound()` 改不动状态码（软 404，OP-86 踩过）。本段下不要再加。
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

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = parseId((await params).id);
  if (id === null) return {};

  const item = await getCase(id);
  if (!item) return {};

  const lang = await currentLang();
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
  const id = parseId((await params).id);
  if (id === null) notFound();

  const [item, lang] = await Promise.all([getCase(id), currentLang()]);
  if (!item) notFound();

  const dict = dictFor(lang);
  const title = caseTitle(item, lang);
  const description = caseDescription(item, lang);
  const hasImage = caseHasImage(item);
  const sector = caseSector(item);
  const publishedDay = isoDatePart(item.createdAt ?? null);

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
                  <Link href="/cases" className="transition-colors hover:text-ink">{dict.nav.cases}</Link>
                </li>
                <li aria-hidden="true" className="text-zinc-300">/</li>
                <li aria-current="page" className="text-ink">{title}</li>
              </ol>
            </nav>

            <article className="pb-16">
              <header className="pb-8">
                {sectorName && (
                  <span className={`mb-4 inline-block rounded-full px-2.5 py-1 text-xs font-medium ${BADGE_STYLE}`}>
                    {sectorName}
                  </span>
                )}
                <span aria-hidden="true" className="mb-4 block h-[3px] w-9 rounded-full bg-accent" />
                <h1 className="text-h2 text-ink md:text-h2-lg">{title}</h1>
              </header>

              {hasImage && (
                <div className="relative mb-10 h-64 overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] md:h-96">
                  <Image
                    src={item.image as string}
                    alt={title}
                    fill
                    className="object-cover"
                    sizes="(min-width: 1024px) 896px, 100vw"
                    quality={85}
                    /* 远程内容图是否跳过优化，走 lib/image-optimization 的单一开关（OP-67）。
                       域名不在 remotePatterns 里时，优化路径会在 SSR 直接失败。 */
                    unoptimized={unoptimizeImage(item.image as string)}
                  />
                </div>
              )}

              {description && <div className="whitespace-pre-line text-body leading-relaxed text-zinc-600">{description}</div>}

              <footer className="mt-12 flex flex-col-reverse gap-3 border-t border-[var(--border-soft)] pt-8 sm:flex-row sm:items-center sm:justify-between">
                <Link href="/cases" className="btn-secondary">{dict.cases.backToList}</Link>
                {/* type=project 让联系表单把"咨询类型"预选为产品咨询。
                    此前这条预填只存在于列表页的弹窗里，现在弹窗已删，入口落在详情页上。
                    正文里带上案例名、行业与页面 URL，否则销售不知道访客在看什么。 */}
                <Link
                  href={`/contact?type=project&subject=${encodeURIComponent(dict.contact.subjects.inquiry)}&message=${encodeURIComponent(
                    dict.cases.inquireMessage
                      .replace('{{name}}', `${title} (${SITE_URL}${caseDetailPath(id)})`)
                      .replace('{{sector}}', sectorName)
                  )}`}
                  className="btn-primary">
                  {dict.cases.inquireSimilarProject}
                </Link>
              </footer>
            </article>
          </div>
        </section>
      </div>
    </>
  );
}
