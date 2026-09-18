'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { apiClient } from '@/lib/api';
import { BADGE_STYLE } from '@/lib/design';
import { formatCount, formatDate, isoDatePart } from '@/lib/format';
import {
  articleCategory,
  articleDateValue,
  articleHasImage,
  articleSummary,
  articleTitle,
  categoryKeys,
  categoryLabel,
  featuredArticle as pickFeaturedArticle,
  newsDetailPath,
  type NewsArticle,
} from '@/lib/news';
import { ArrowDown, ArrowRight, DocumentDuplicate, Warning } from '@/components/icons';

/**
 * 新闻动态页（客户端交互层）。列表数据由服务端 page.tsx 取好后经 props 传入。
 *
 * 本轮修掉的缺陷（原《新闻动态页优化-未完成与待决清单》已归档进 docs/handbook/优化点.md §11）：
 * - 整页在 useEffect 里取数 → 首屏 HTML 只有一个 spinner，一条新闻正文都没有。
 * - 报错文案硬编码中文（`'加载新闻失败，请刷新重试'`），其余 9 种语言的访客会看到中文，
 *   且"刷新"按钮走 window.location.reload() 会整页重载并丢掉当前筛选。
 * - `let arts = articles; ... arts.sort()` 在无筛选时**就地排序了 state 数组**，
 *   同时把后台的 sortOrder 排序权丢掉了（后端是 sortOrder asc + createdAt desc）。
 * - 卡片是带 onClick 的 <div>：键盘完全打不开弹窗、读屏不认为可交互；精选卡也一样。
 * - 分类徽章配色 `badgeColors[category]` 无兜底 → 未知分类渲染成 className="... undefined"；
 *   筛选项只来自前台硬编码的 4 项 → 数据里的新分类既无筛选项也无法收窄。
 * - 日期只用 `isZh ? 'zh-CN' : 'en-US'`：其余 8 种语言一律看到英文月份。
 * - 三种空态混同（"一条都没发布"也说"该分类暂无新闻"）。
 * - 筛选条 `sticky top-16`(64px) 被滚动后的固定导航栏(80px) 压住；筛选按钮约 40px 高、
 *   非激活态对比度不足、缺 aria-pressed 与分组语义。
 *
 * 再本轮的改动（OP-09 前端半边）：卡片从"覆盖式按钮 + 弹窗"改为**覆盖式链接**，
 * 指向 `/news/<id>` 详情页。弹窗连同它自己的 Escape / 滚动锁 / 焦点管理与自写的 Tab 循环
 * 一起删除 —— 文章此前没有独立 URL、不能被单独收录，而这个弹窗是唯一原因。
 */

export type { NewsArticle };

interface NewsClientProps {
  /** 服务端取回的已发布新闻。取数失败时为空数组。 */
  initialArticles: NewsArticle[];
  /** 服务端取数失败时的原因（用于区分"没有数据"与"加载失败"）。 */
  initialError?: boolean;
}

/** 每次"加载更多"追加的条数。 */
const PAGE_SIZE = 6;

export default function NewsClient({ initialArticles, initialError = false }: NewsClientProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  const [articles, setArticles] = React.useState<NewsArticle[]>(initialArticles);
  const [error, setError] = React.useState(initialError);
  const [retrying, setRetrying] = React.useState(false);
  const [activeCategory, setActiveCategory] = React.useState<string | null>(null);
  const [visibleCount, setVisibleCount] = React.useState(PAGE_SIZE);

  /** 客户端重试：服务端已经取过一次并失败时，允许用户原地重来，不整页重载。 */
  const retry = React.useCallback(async () => {
    setRetrying(true);
    try {
      const res = await apiClient.getPublicNews();
      if (res.success && Array.isArray(res.data)) {
        setArticles(res.data as NewsArticle[]);
        setError(false);
      } else {
        setError(true);
      }
    } catch {
      setError(true);
    } finally {
      setRetrying(false);
    }
  }, []);

  const hasArticles = articles.length > 0;
  const hasFilter = activeCategory !== null;

  // 精选位只在"未筛选"时出现：否则筛到"公司新闻"时顶部仍挂着一条产品新闻，与筛选自相矛盾。
  const featured = hasFilter ? null : pickFeaturedArticle(articles);

  const filtered = hasFilter
    ? articles.filter((article) => articleCategory(article) === activeCategory)
    : articles;

  // 未筛选时把精选那篇从网格里去掉：同一篇文章不该在首屏出现两次。
  const listed = featured ? filtered.filter((article) => article.id !== featured.id) : filtered;
  const visible = listed.slice(0, visibleCount);
  const hasMore = visibleCount < listed.length;

  const filterKeys = categoryKeys(articles);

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

      {/* Featured：只放后端顺序里的第一篇精选；筛选态下整块不渲染 */}
      {featured && (
        <section className="bg-white py-16">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            <article className="group relative overflow-hidden rounded-2xl border border-zinc-100 transition-shadow duration-300 focus-within:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.12)] hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.08)]">
              {/* 整卡可点：铺满卡片的空文本 <Link>（可访问名来自 aria-label）。
                  为什么不用"链接包住内容"：读屏会把链接内部的一切都算进链接名，
                  于是标题层级与"整卡可点"两者都要不到。覆盖式链接让 <h2> 保持真标题。
                  这里**没有** aria-haspopup：它已不是弹窗触发器，而是指向详情页的导航。 */}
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

      {/* 筛选条：没有文章时不渲染（此时一个筛选按钮都没有，留着只是占位）。
          top-20（80px）= 滚动后 Navbar 的实际高度；此前 top-16（64px）会被压在导航栏下面。 */}
      {hasArticles && !error && (
        <section className="sticky top-20 z-20 scroll-mt-24 border-b border-zinc-100 bg-white py-6">
          <div className="mx-auto max-w-7xl space-y-4 px-6 lg:px-8">
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('news.filterLabel')}>
              <button
                type="button"
                onClick={() => {
                  setActiveCategory(null);
                  setVisibleCount(PAGE_SIZE);
                }}
                aria-pressed={!hasFilter}
                className={`${chipBase} ${!hasFilter ? chipOn : chipOff}`}>
                {t('news.all')}
              </button>
              {filterKeys.map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setActiveCategory(key);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  aria-pressed={activeCategory === key}
                  className={`${chipBase} ${activeCategory === key ? chipOn : chipOff}`}>
                  {categoryLabel(key, t)}
                </button>
              ))}
            </div>

            {/* 计数：只在筛选时出现，让"少了几条"这件事可见 */}
            {hasFilter && (
              <p aria-live="polite" className="text-sm tabular-nums text-zinc-600">
                {t('news.showingCount', {
                  shown: formatCount(filtered.length, lang),
                  total: formatCount(articles.length, lang),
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
                {t('news.articleCount', { count: formatCount(articles.length, lang) })}
              </p>
            )}
            <h2 id="news-list-title" className="text-3xl font-semibold tracking-tight text-zinc-900 md:text-4xl">
              {t('news.heading')}
            </h2>
          </div>

          {/* 加载失败：与"没有数据"分开，并给原地重试与联系入口 */}
          {error && !hasArticles && (
            <div className="py-20 text-center">
              <Warning size={64} className="mx-auto mb-4 text-zinc-200" />
              <h3 className="mb-2 text-lg font-medium text-zinc-700">{t('news.errorTitle')}</h3>
              <p className="mb-6 text-zinc-600">{t('news.errorHint')}</p>
              <button
                type="button"
                onClick={retry}
                disabled={retrying}
                className="btn-primary mx-auto mb-3 disabled:cursor-default disabled:opacity-50">
                {retrying ? t('news.loading') : t('news.retry')}
              </button>
              <div>
                <Link href="/contact" className="btn-secondary">{t('news.contactUs')}</Link>
              </div>
            </div>
          )}

          {/* 一条新闻都没有：与"该分类无结果"分开表述，且这时不显示"查看全部新闻"（点了没有效果） */}
          {!error && !hasArticles && (
            <div className="py-20 text-center">
              <DocumentDuplicate size={64} className="mx-auto mb-4 text-zinc-200" />
              <h3 className="mb-2 text-lg font-medium text-zinc-700">{t('news.emptyTitle')}</h3>
              <p className="mb-6 text-zinc-600">{t('news.emptyHint')}</p>
              <Link href="/contact" className="btn-primary">{t('news.contactUs')}</Link>
            </div>
          )}

          {/* 该分类下没有文章：判据用 filtered（不是 listed）—— 只有一篇文章且它是精选时，
              listed 会因为是空的而误报"该分类暂无新闻" */}
          {hasArticles && hasFilter && filtered.length === 0 && (
            <div className="py-20 text-center">
              <DocumentDuplicate size={64} className="mx-auto mb-4 text-zinc-200" />
              <h3 className="mb-4 text-lg font-medium text-zinc-700">{t('news.noNewsInCategory')}</h3>
              <button
                type="button"
                onClick={() => {
                  setActiveCategory(null);
                  setVisibleCount(PAGE_SIZE);
                }}
                className="btn-primary mx-auto">
                {t('news.viewAllNews')}
              </button>
            </div>
          )}

          {/* 列表网格：lg 断点才分两列 —— 卡片是"图 + 文案"横排，768px 下两列会把文案挤到约 100px */}
          {visible.length > 0 && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {visible.map((article) => {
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

          {hasMore && (
            <div className="mt-12 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                className="btn-primary">
                {t('news.loadMore')}
                <ArrowDown size={16} />
              </button>
            </div>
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
