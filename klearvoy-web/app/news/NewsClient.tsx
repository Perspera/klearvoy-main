'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { BADGE_STYLE } from '@/lib/design';
import { formatCount, formatDate, isoDatePart } from '@/lib/format';
import {
  articleCategory,
  articleDateValue,
  articleHasImage,
  articleSummary,
  articleTitle,
  categoryLabel,
  featuredArticle as pickFeaturedArticle,
  newsDetailPath,
  type NewsArticle,
} from '@/lib/news';
import { newsFilterPath } from '@/lib/news-query';
import { ArrowRight, ChevronEnd, ChevronStart, DocumentDuplicate, Warning } from '@/components/icons';

/**
 * 新闻动态页（客户端交互层）。数据由服务端 page.tsx 取好（**已分页、已按分类筛选**）经 props 传入。
 *
 * ## B13：从"全量拉取 + 客户端筛选 + 加载更多"改为**服务端分页 + URL 状态源**
 *
 * 本组件因此**不再持有列表状态**：筛选与翻页都走真实导航（`<Link>` 改 URL）→ 服务端重新取数
 * → 前进/后退天然可用、筛选结果可外链。"加载更多"随之换成**页码分页**（与 `/products`、`/cases`
 * 同一范式）—— 客户端增量显示与服务端分页是两套语义，混用会让"第几页"无处表达。
 *
 * ⚠️ **精选位只在第 1 页且未筛选时渲染**：它依赖"整份列表里第一篇 featured"，
 * 而分页后只拿得到当前页 —— 若逐页判断，翻到第 2 页时精选位会凭空消失（版式跳变）。
 * 把它钉在第 1 页，语义仍是"最新一篇精选"，且与筛选态互斥（筛"公司新闻"时顶部挂一条产品新闻
 * 自相矛盾）。
 *
 * 历史沿革（保留）：整页曾在 useEffect 里取数（首屏只有 spinner）、报错文案硬编码中文、
 * 无筛选时**就地排序了 state 数组**（丢掉了后台 sortOrder 排序权）、卡片曾是带 onClick 的 `<div>`、
 * 分类徽章配色无兜底、日期只用 zh-CN/en-US、三种空态混同 —— 均已修。
 */

export type { NewsArticle };

interface NewsClientProps {
  /** 当前页的已发布新闻（服务端已筛选、已分页）。取数失败时为空数组。 */
  articles: NewsArticle[];
  /** **筛选后**的总篇数（不是当前页篇数）。 */
  totalElements: number;
  /** 总页数（后端回显；`page > totalPages` 时不重定向、不 404，由空态呈现）。 */
  totalPages: number;
  /** 当前页码（**1 起**，与 URL `?page=` 同口径）。 */
  page: number;
  /** 当前生效的分类代码。 */
  activeCategory: string | null;
  /** 筛选条的分类清单（固定清单 + 服务端去重值）。 */
  categoryOptions: string[];
  /** 服务端取数失败的原因（用于区分"没有数据"与"加载失败"）。 */
  fetchError?: string;
}

export default function NewsClient({
  articles,
  totalElements,
  totalPages,
  page,
  activeCategory,
  categoryOptions,
  fetchError,
}: NewsClientProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const router = useRouter();

  const hasArticles = articles.length > 0;
  const hasFilter = activeCategory !== null;

  // 精选位：只在第 1 页且未筛选时出现（理由见文件头注释）。
  const featured = !hasFilter && page === 1 ? pickFeaturedArticle(articles) : null;

  // 把精选那篇从网格里去掉：同一篇文章不该在首屏出现两次。
  const listed = featured ? articles.filter((article) => article.id !== featured.id) : articles;

  /** 日期：按当前语言本地化，并用 <time> 给出机器可读值。 */
  const renderDate = (article: NewsArticle) => {
    const iso = articleDateValue(article);
    if (!iso) return null;
    return (
      /* suppressHydrationWarning：Node 与浏览器可能带不同版本的 ICU/CLDR 数据，
         月份写法在极端情况下会差一个字符。时区差异已由 formatDate() 按 UTC 解释消除，
         这里只兜住 ICU 版本差异，避免整棵树 hydration 失败。 */
      <time dateTime={isoDatePart(iso) ?? undefined} suppressHydrationWarning className="text-sm text-zinc-500">
        {formatDate(iso, lang)}
      </time>
    );
  };

  const renderBadge = (article: NewsArticle, className = '') => {
    const category = articleCategory(article);
    if (!category) return null;
    return (
      <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${BADGE_STYLE} ${className}`}>
        {categoryLabel(category, t)}
      </span>
    );
  };

  const chipBase = 'min-h-11 rounded-2xl px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer';
  const chipOn = 'bg-zinc-900 text-white';
  const chipOff = 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200';

  return (
    <div className="min-h-dvh bg-white">
      {/* Hero */}
      <section className="relative flex min-h-[50vh] items-center overflow-hidden bg-zinc-950">
        <div className="absolute inset-0">
          {/* 装饰图（标题已经在正文里，alt 留空，避免读屏重复播报） */}
          <Image src="/assets/images/hero/home-banner-bg.png" alt="" fill className="object-cover opacity-50" preload sizes="100vw" quality={90} />
          <div className="absolute inset-0 bg-gradient-to-r from-zinc-950 via-zinc-950/60 to-zinc-950/20" />
        </div>
        <div className="relative z-10 mx-auto w-full max-w-7xl px-6 py-24 lg:px-8">
          <h1 className="mb-4 text-4xl font-semibold tracking-tight text-white md:text-5xl">{t('news.title')}</h1>
          <p className="max-w-2xl text-sm leading-relaxed text-zinc-300 md:text-base">{t('news.heroSubtitle')}</p>
        </div>
      </section>

      {/* Featured：第 1 页 + 未筛选时渲染整块 */}
      {featured && (
        <section className="bg-white py-16">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            <article className="group relative overflow-hidden rounded-2xl border border-zinc-100 transition-shadow duration-300 focus-within:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.12)] hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.08)]">
              {/* 整卡可点：铺满卡片的空文本 <Link>（可访问名来自 aria-label）。
                  为什么不用"链接包住内容"：读屏会把链接内部的一切都算进链接名，
                  于是标题层级与"整卡可点"两者都要不到。覆盖式链接让 <h2> 保持真标题。 */}
              <Link
                href={newsDetailPath(featured.id)}
                aria-label={t('news.viewDetailsLabel', { name: articleTitle(featured, lang) })}
                className="absolute inset-0 z-10 cursor-pointer rounded-2xl focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-zinc-900"
              />
              <div className="grid grid-cols-1 lg:grid-cols-2">
                <div className="relative h-72 lg:h-96">
                  {articleHasImage(featured) ? (
                    <Image
                      src={featured.image as string}
                      alt={articleTitle(featured, lang)}
                      fill
                      className="object-cover"
                      sizes="(min-width: 1024px) 50vw, 100vw"
                      quality={85}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-zinc-100">
                      <DocumentDuplicate size={64} className="text-zinc-300" />
                    </div>
                  )}
                  <div className="absolute start-4 top-4">
                    <span className="rounded-full bg-zinc-900 px-3 py-1 text-xs font-medium text-white">{t('news.featured')}</span>
                  </div>
                </div>
                <div className="flex flex-col justify-center bg-zinc-50 p-8 lg:p-12">
                  <div className="mb-3 flex flex-wrap items-center gap-3">
                    {renderBadge(featured)}
                    {renderDate(featured)}
                  </div>
                  <h2 className="mb-4 text-2xl font-semibold tracking-tight text-zinc-900 md:text-3xl">{articleTitle(featured, lang)}</h2>
                  <p className="mb-6 leading-relaxed text-zinc-600 line-clamp-3">{articleSummary(featured, lang)}</p>
                  <span className="inline-flex items-center gap-1 text-sm font-medium text-zinc-700">
                    {t('news.readFullArticle')}
                    <ArrowRight size={16} className="transition-transform group-hover:translate-x-1 rtl:group-hover:-translate-x-1" />
                  </span>
                </div>
              </div>
            </article>
          </div>
        </section>
      )}

      {/* 筛选条：没有文章或加载失败时不渲染（此时一个筛选按钮都没有，留着只是占位）。
          每项都是 <Link>：改 URL → 服务端重新取数，可外链、可后退。换筛选时回到第 1 页。
          top-20（80px）= 滚动后 Navbar 的实际高度；此前 top-16（64px）会被压在导航栏下面。 */}
      {hasArticles && !fetchError && (
        <section className="sticky top-20 z-20 scroll-mt-24 border-b border-zinc-100 bg-white py-6">
          <div className="mx-auto max-w-7xl space-y-4 px-6 lg:px-8">
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('news.filterLabel')}>
              <Link
                href={newsFilterPath({ category: null, page: null })}
                aria-pressed={!hasFilter}
                className={`${chipBase} ${!hasFilter ? chipOn : chipOff}`}>
                {t('news.all')}
              </Link>
              {categoryOptions.map((key) => (
                <Link
                  key={key}
                  href={newsFilterPath({ category: key, page: null })}
                  aria-pressed={activeCategory === key}
                  className={`${chipBase} ${activeCategory === key ? chipOn : chipOff}`}>
                  {categoryLabel(key, t)}
                </Link>
              ))}
            </div>

            {/* 计数：只在筛选时出现。分母是**筛选后的总篇数**（不是当前页篇数）——
                后者会随翻页变化，看起来像"数据变少了"。 */}
            {hasFilter && (
              <p aria-live="polite" className="text-sm tabular-nums text-zinc-600">
                {t('news.showingCount', {
                  shown: formatCount(articles.length, lang),
                  total: formatCount(totalElements, lang),
                })}
              </p>
            )}
          </div>
        </section>
      )}

      {/* 列表 */}
      <section className="bg-white py-20">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className="mb-12">
            {hasArticles && (
              <p className="mb-3 text-xs tabular-nums text-zinc-500">
                {t('news.articleCount', { count: formatCount(totalElements, lang) })}
              </p>
            )}
            <h2 id="news-list-title" className="text-3xl font-semibold tracking-tight text-zinc-900 md:text-4xl">
              {t('news.heading')}
            </h2>
          </div>

          {/* 加载失败：重试走 `router.refresh()`（重跑服务端组件），不整页重载、不丢当前筛选。 */}
          {fetchError && !hasArticles && (
            <div className="py-20 text-center">
              <Warning size={64} className="mx-auto mb-4 text-zinc-200" />
              <h3 className="mb-2 text-lg font-medium text-zinc-700">{t('news.errorTitle')}</h3>
              <p className="mb-6 text-zinc-600">{t('news.errorHint')}</p>
              <button type="button" onClick={() => router.refresh()} className="btn-primary mx-auto mb-3">
                {t('news.retry')}
              </button>
              <div>
                <Link href="/contact" className="btn-secondary">{t('news.contactUs')}</Link>
              </div>
            </div>
          )}

          {/* 一条都没有（无筛选）：与"该分类无结果"分开表述 */}
          {!fetchError && !hasArticles && !hasFilter && (
            <div className="py-20 text-center">
              <DocumentDuplicate size={64} className="mx-auto mb-4 text-zinc-200" />
              <h3 className="mb-2 text-lg font-medium text-zinc-700">{t('news.emptyTitle')}</h3>
              <p className="mb-6 text-zinc-600">{t('news.emptyHint')}</p>
              <Link href="/contact" className="btn-primary">{t('news.contactUs')}</Link>
            </div>
          )}

          {/* 该分类下没有文章（含 `page` 越界：后端对越界页返回空 content，这里同样落到空态） */}
          {!fetchError && !hasArticles && hasFilter && (
            <div className="py-20 text-center">
              <DocumentDuplicate size={64} className="mx-auto mb-4 text-zinc-200" />
              <h3 className="mb-4 text-lg font-medium text-zinc-700">{t('news.noNewsInCategory')}</h3>
              <Link href={newsFilterPath({ category: null, page: null })} className="btn-primary mx-auto">
                {t('news.viewAllNews')}
              </Link>
            </div>
          )}

          {/* 列表网格：lg 断点才分两列 —— 卡片是"图 + 文案"横排，768px 下两列会把文案挤到约 100px */}
          {listed.length > 0 && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {listed.map((article) => {
                const name = articleTitle(article, lang);
                const summary = articleSummary(article, lang);
                return (
                  <article key={article.id} className="group relative overflow-hidden rounded-2xl border border-zinc-100 bg-white transition-shadow duration-300 focus-within:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.12)] hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.08)]">
                    {/* 覆盖式链接：键盘可达、命中区整卡，且标题仍是真标题 */}
                    <Link
                      href={newsDetailPath(article.id)}
                      aria-label={t('news.viewDetailsLabel', { name })}
                      className="absolute inset-0 z-10 cursor-pointer rounded-2xl focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-zinc-900"
                    />
                    <div className="flex flex-col sm:flex-row">
                      <div className="relative h-48 w-full shrink-0 overflow-hidden bg-zinc-50 sm:h-auto sm:w-52">
                        {articleHasImage(article) ? (
                          <Image
                            src={article.image as string}
                            alt={name}
                            fill
                            className="object-cover transition-transform duration-500 group-hover:scale-105"
                            sizes="(min-width: 640px) 208px, 100vw"
                            quality={85}
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center">
                            <DocumentDuplicate size={40} className="text-zinc-300" />
                          </div>
                        )}
                        <div className="absolute start-3 top-3">{renderBadge(article)}</div>
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col justify-center p-6">
                        <div className="mb-2 flex flex-wrap items-center gap-3">
                          {renderDate(article)}
                          {Boolean(article.featured) && (
                            <span className="rounded-full bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white">{t('news.featured')}</span>
                          )}
                        </div>
                        <h3 className="mb-2 text-lg font-semibold text-zinc-900 line-clamp-2">{name}</h3>
                        {summary && <p className="mb-3 text-sm leading-relaxed text-zinc-600 line-clamp-2">{summary}</p>}
                        <span className="inline-flex items-center gap-1 text-sm font-medium text-zinc-700 transition-colors group-hover:text-zinc-900">
                          {t('news.readMore')}
                          <ArrowRight size={16} className="transition-transform group-hover:translate-x-1 rtl:group-hover:-translate-x-1" />
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* 分页（替代原"加载更多"）：真实导航（Link）→ 服务端重新取数，前进/后退天然可用。 */}
          {hasArticles && totalPages > 1 && (
            <nav
              aria-label={t('news.paginationLabel')}
              className="mt-12 flex items-center justify-center gap-4 border-t border-zinc-100 pt-8">
              {page > 1 ? (
                <Link href={newsFilterPath({ category: activeCategory, page: page - 1 })} className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl bg-zinc-100 px-4 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-200">
                  <ChevronStart size={16} />
                  {t('news.prevPage')}
                </Link>
              ) : (
                <span aria-hidden="true" className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl bg-zinc-50 px-4 py-2.5 text-sm font-medium text-zinc-300">
                  <ChevronStart size={16} />
                  {t('news.prevPage')}
                </span>
              )}
              <p aria-live="polite" className="text-sm tabular-nums text-zinc-600">
                {t('news.pageStatus', { page, total: totalPages })}
              </p>
              {page < totalPages ? (
                <Link href={newsFilterPath({ category: activeCategory, page: page + 1 })} className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl bg-zinc-100 px-4 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-200">
                  {t('news.nextPage')}
                  <ChevronEnd size={16} />
                </Link>
              ) : (
                <span aria-hidden="true" className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl bg-zinc-50 px-4 py-2.5 text-sm font-medium text-zinc-300">
                  {t('news.nextPage')}
                  <ChevronEnd size={16} />
                </span>
              )}
            </nav>
          )}
        </div>
      </section>

      {/* CTA */}
      <section className="bg-zinc-50 py-24">
        <div className="mx-auto max-w-2xl px-6 text-center lg:px-8">
          <h2 className="mb-4 text-3xl font-semibold tracking-tight text-zinc-900">{t('news.ctaTitle')}</h2>
          <p className="mb-8 text-zinc-600">{t('news.ctaDescription')}</p>
          <Link href="/contact" className="btn-primary">
            {t('news.contactUs')}
            <ArrowRight size={16} />
          </Link>
        </div>
      </section>
    </div>
  );
}
