'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import {
  caseDescription,
  caseDetailPath,
  caseHasImage,
  caseTitle,
  sectorLabel,
  type CaseProject,
} from '@/lib/cases';
import { BADGE_STYLE } from '@/lib/design';
import { formatCount } from '@/lib/format';
import { casesFilterPath } from '@/lib/cases-query';
import { ArrowRight, ChevronEnd, ChevronStart, Document, Photo, Warning } from '@/components/icons';

/**
 * 案例展示页（客户端交互层）。数据由服务端 page.tsx 取好（**已分页、已按行业筛选**）经 props 传入。
 *
 * ## B13：从"全量拉取 + 客户端筛选"改为**服务端分页 + URL 状态源**
 *
 * 本组件因此**不再持有列表状态**：筛选与翻页都走真实导航（`<Link>` 改 URL）→ 服务端重新取数
 * → 浏览器前进/后退天然可用、筛选结果可外链。之所以必须连筛选一起下推，是因为
 * **"筛选只作用于当前页"是静默的错误结果**（比原来的全量拉取更糟），而不是性能问题。
 *
 * 历史沿革（保留）：错误文案曾硬编码中文、卡片曾是带 onClick 的 `<div>`（键盘完全不可用）、
 * 行业标签曾在前台硬编码中英双语、筛选条 `sticky top-16` 会被固定导航栏压住 —— 均已修。
 */

export type { CaseProject };

interface CasesClientProps {
  /** 当前页的已发布案例（服务端已筛选、已分页）。取数失败时为空数组。 */
  cases: CaseProject[];
  /** **筛选后**的总条数（不是当前页条数）。 */
  totalElements: number;
  /** 总页数（后端回显；`page > totalPages` 时不重定向、不 404，由空态呈现）。 */
  totalPages: number;
  /** 当前页码（**1 起**，与 URL `?page=` 同口径）。 */
  page: number;
  /** 当前生效的行业代码。 */
  activeSector: string | null;
  /** 筛选条的行业清单（固定清单 + 服务端去重值）。 */
  sectorOptions: string[];
  /** 服务端取数失败的原因（用于区分"没有数据"与"加载失败"）。 */
  fetchError?: string;
}

export default function CasesClient({
  cases,
  totalElements,
  totalPages,
  page,
  activeSector,
  sectorOptions,
  fetchError,
}: CasesClientProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const router = useRouter();

  const hasCases = cases.length > 0;
  const hasFilter = activeSector !== null;

  const chipBase = 'min-h-11 rounded-2xl px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer';
  const chipOn = 'bg-zinc-900 text-white';
  const chipOff = 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200';

  return (
    <div className="min-h-dvh bg-white">
      {/* Hero */}
      <section className="relative flex min-h-[50vh] items-center overflow-hidden bg-zinc-950">
        <div className="absolute inset-0">
          <Image src="/assets/images/team/global-sales-team.png" alt="" fill className="object-cover opacity-50" preload sizes="100vw" quality={90} />
          <div className="absolute inset-0 bg-gradient-to-r from-zinc-950 via-zinc-950/60 to-zinc-950/20" />
        </div>
        <div className="relative z-10 mx-auto w-full max-w-7xl px-6 py-24 lg:px-8">
          <h1 className="mb-4 text-4xl font-semibold tracking-tight text-white md:text-5xl">{t('cases.title')}</h1>
          <p className="max-w-2xl text-sm leading-relaxed text-zinc-300 md:text-base">{t('cases.heroSubtitle')}</p>
        </div>
      </section>

      {/* 筛选条：加载失败或本页无案例时不渲染（此时一个筛选按钮都没有，留着只是占位）。
          每项都是 <Link>：改 URL → 服务端重新取数，可外链、可后退。换筛选时回到第 1 页 ——
          否则从"第 3 页"切到另一个行业会落在新结果集的第 3 页，多数情况下是空页。
          top-20（80px）= 滚动后 Navbar 的实际高度；此前 top-16 会被压在固定导航栏下面。 */}
      {hasCases && (
        <section className="sticky top-20 z-20 scroll-mt-24 border-b border-zinc-100 bg-white py-6">
          <div className="mx-auto max-w-7xl space-y-4 px-6 lg:px-8">
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('cases.filterLabel')}>
              <Link
                href={casesFilterPath({ sector: null, page: null })}
                aria-pressed={!hasFilter}
                className={`${chipBase} ${!hasFilter ? chipOn : chipOff}`}>
                {t('cases.allCases')}
              </Link>
              {sectorOptions.map((key) => (
                <Link
                  key={key}
                  href={casesFilterPath({ sector: key, page: null })}
                  aria-pressed={activeSector === key}
                  className={`${chipBase} ${activeSector === key ? chipOn : chipOff}`}>
                  {sectorLabel(key, t)}
                </Link>
              ))}
            </div>

            {/* 计数：只在筛选时出现，让"少了几条"这件事可见。
                ⚠️ 分母是**筛选后的总条数**（`totalElements`），不是当前页条数 —— 后者会随翻页
                变化，看起来像"数据变少了"。 */}
            {hasFilter && (
              <p aria-live="polite" className="text-sm tabular-nums text-zinc-600">
                {t('cases.showingCount', {
                  shown: formatCount(cases.length, lang),
                  total: formatCount(totalElements, lang),
                })}
              </p>
            )}
          </div>
        </section>
      )}

      {/* Cases */}
      <section className="bg-white py-20">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className="mb-12">
            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="text-xs font-medium uppercase tracking-[0.2em] text-zinc-500">{t('cases.subtitle')}</p>
              {hasCases && (
                <p className="text-xs tabular-nums text-zinc-500">{t('cases.caseCount', { count: formatCount(totalElements, lang) })}</p>
              )}
            </div>
            <h2 className="text-3xl font-semibold tracking-tight text-zinc-900 md:text-4xl">{t('cases.heading')}</h2>
          </div>

          {/* 加载失败：重试走 `router.refresh()`（重跑服务端组件），不整页重载。 */}
          {fetchError && !hasCases && (
            <div className="py-20 text-center">
              <Warning size={64} className="mx-auto mb-4 text-zinc-200" />
              <h3 className="mb-2 text-lg font-medium text-zinc-700">{t('cases.errorTitle')}</h3>
              <p className="mb-6 text-zinc-600">{t('cases.errorHint')}</p>
              <button type="button" onClick={() => router.refresh()} className="btn-primary mx-auto mb-3">
                {t('cases.retry')}
              </button>
              <div>
                <Link href="/contact" className="btn-secondary">{t('cases.contactUs')}</Link>
              </div>
            </div>
          )}

          {/* 暂无数据（无筛选）：与"该行业无案例"分开表述 */}
          {!fetchError && !hasCases && !hasFilter && (
            <div className="py-20 text-center">
              <Document size={64} className="mx-auto mb-4 text-zinc-200" />
              <h3 className="mb-2 text-lg font-medium text-zinc-700">{t('cases.emptyTitle')}</h3>
              <p className="mb-6 text-zinc-600">{t('cases.emptyHint')}</p>
              <Link href="/contact" className="btn-primary">{t('cases.contactUs')}</Link>
            </div>
          )}

          {/* 该筛选下无结果（含 `page` 越界：后端对越界页返回空 content，这里同样落到空态） */}
          {!fetchError && !hasCases && hasFilter && (
            <div className="py-20 text-center">
              <Document size={64} className="mx-auto mb-4 text-zinc-200" />
              <h3 className="mb-4 text-lg font-medium text-zinc-700">{t('cases.noCasesInFilter')}</h3>
              <Link href={casesFilterPath({ sector: null, page: null })} className="btn-primary mx-auto">
                {t('cases.clearFilter')}
              </Link>
            </div>
          )}

          {/* 案例网格（lg 断点才分两列；卡片是"图 + 文案"横排） */}
          {hasCases && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {cases.map((c) => {
                const name = caseTitle(c, lang);
                const desc = caseDescription(c, lang);
                return (
                  <article key={c.id} className="group relative overflow-hidden rounded-2xl border border-zinc-100 bg-white transition-shadow duration-300 focus-within:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.12)] hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.08)]">
                    {/* 整卡可点：铺满卡片的空文本 <Link>（可访问名来自 aria-label）。
                        这里**没有** aria-haspopup：它是指向详情页的导航，不是弹窗触发器。
                        这个"覆盖式而非包住内容"的形状由 lib/a11y.test.ts 与
                        lib/detail-pages.test.ts 两处守卫（前者守 a11y 形状，后者守 href 指向详情页）。 */}
                    <Link
                      href={caseDetailPath(c.id)}
                      aria-label={t('cases.viewDetailsLabel', { name })}
                      className="absolute inset-0 z-10 cursor-pointer rounded-2xl focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-zinc-900"
                    />
                    <div className="flex flex-col sm:flex-row">
                      <div className="relative h-56 w-full shrink-0 overflow-hidden bg-zinc-50 sm:h-auto sm:w-60">
                        {caseHasImage(c) ? (
                          <Image src={c.image as string} alt={name} fill className="object-cover transition-transform duration-500 group-hover:scale-105" sizes="(min-width: 640px) 240px, 100vw" quality={85} loading="lazy" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center">
                            <Photo size={48} className="text-zinc-300" />
                          </div>
                        )}
                        <div className="absolute start-3 top-3">
                          <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${BADGE_STYLE}`}>{sectorLabel(c.sector, t)}</span>
                        </div>
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col justify-center p-6">
                        <h3 className="mb-2 text-lg font-semibold text-zinc-900">{name}</h3>
                        {desc && <p className="mb-4 line-clamp-3 text-sm leading-relaxed text-zinc-600">{desc}</p>}
                        <span className="inline-flex items-center gap-1 text-sm font-medium text-zinc-700 transition-colors group-hover:text-zinc-900">
                          {t('cases.viewDetails')}
                          <ArrowRight size={16} className="transition-transform group-hover:translate-x-1 rtl:group-hover:-translate-x-1" />
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* 分页：真实导航（Link）→ 服务端重新取数，浏览器前进/后退天然可用。
              页码 1 起：第 1 页无"上一页"，末页无"下一页"。 */}
          {hasCases && totalPages > 1 && (
            <nav
              aria-label={t('cases.paginationLabel')}
              className="mt-12 flex items-center justify-center gap-4 border-t border-zinc-100 pt-8">
              {page > 1 ? (
                <Link href={casesFilterPath({ sector: activeSector, page: page - 1 })} className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl bg-zinc-100 px-4 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-200">
                  <ChevronStart size={16} />
                  {t('cases.prevPage')}
                </Link>
              ) : (
                <span aria-hidden="true" className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl bg-zinc-50 px-4 py-2.5 text-sm font-medium text-zinc-300">
                  <ChevronStart size={16} />
                  {t('cases.prevPage')}
                </span>
              )}
              <p aria-live="polite" className="text-sm tabular-nums text-zinc-600">
                {t('cases.pageStatus', { page, total: totalPages })}
              </p>
              {page < totalPages ? (
                <Link href={casesFilterPath({ sector: activeSector, page: page + 1 })} className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl bg-zinc-100 px-4 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-200">
                  {t('cases.nextPage')}
                  <ChevronEnd size={16} />
                </Link>
              ) : (
                <span aria-hidden="true" className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl bg-zinc-50 px-4 py-2.5 text-sm font-medium text-zinc-300">
                  {t('cases.nextPage')}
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
          <h2 className="mb-4 text-3xl font-semibold tracking-tight text-zinc-900">{t('cases.ctaTitle')}</h2>
          <p className="mb-8 text-zinc-600">{t('cases.ctaDescription')}</p>
          <div className="flex flex-col justify-center gap-4 sm:flex-row">
            <Link href="/contact" className="btn-primary">{t('cases.contactUs')} <ArrowRight size={16} /></Link>
            <Link href="/products" className="btn-secondary">{t('cases.browseProducts')}</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
