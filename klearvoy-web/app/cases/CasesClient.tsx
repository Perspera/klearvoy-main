'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { apiClient } from '@/lib/api';
import {
  caseDescription,
  caseDetailPath,
  caseHasImage,
  caseTitle,
  sectorKeys,
  sectorLabel,
  type CaseProject,
} from '@/lib/cases';
import { BADGE_STYLE } from '@/lib/design';
import { formatCount } from '@/lib/format';
import { ArrowRight, Document, Photo, Warning } from '@/components/icons';

/**
 * 案例展示页（客户端交互层）。列表数据由服务端 page.tsx 取好后经 props 传入。
 *
 * 本轮修掉的缺陷（原《案例展示页优化-未完成与待决清单》已归档进 docs/handbook/优化点.md §11）：
 * - 错误文案硬编码中文（`'加载案例失败，请刷新重试'`），其余 9 种语言的访客会看到中文报错，
 *   且"刷新"按钮走 window.location.reload() 会整页重载。现改为走语言包 + 原地重试。
 * - 卡片是带 onClick 的 <div>：键盘完全不可用、读屏不认为可交互，整卡点击区也不足 44px。
 * - 行业标签在前台硬编码了中英双语文案（sectorLabels），与语言包里的 cases.sectors.* 重复。
 * - sectorBg 没有兜底色，未知 sector 会得到 className="undefined"。
 * - 筛选条 sticky top-16 会被固定导航栏压住（导航栏滚动后约 80px）。
 * - 空态把"还没发布任何案例"与"该行业暂无案例"当成同一种。
 * - 筛选按钮高度约 38px、非激活态灰底灰字对比度不足，且缺 aria-pressed / 分组语义。
 *
 * 再本轮的改动（OP-09 前端半边）：卡片从"覆盖式按钮 + 弹窗"改为**覆盖式链接**，
 * 指向 `/cases/<id>` 详情页。弹窗连同它的 Escape / 滚动锁 / 焦点陷阱三套逻辑一起删除 ——
 * 案例此前没有独立 URL、不能被单独收录，而这个弹窗是唯一原因。
 */

export type { CaseProject };

interface CasesClientProps {
  /** 服务端取回的已发布案例。取数失败时为空数组。 */
  initialCases: CaseProject[];
  /** 服务端取数失败时的原因（用于区分"没有数据"与"加载失败"）。 */
  initialError?: boolean;
}

export default function CasesClient({ initialCases, initialError = false }: CasesClientProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  const [cases, setCases] = React.useState<CaseProject[]>(initialCases);
  const [error, setError] = React.useState(initialError);
  const [retrying, setRetrying] = React.useState(false);
  const [activeFilter, setActiveFilter] = React.useState<string | null>(null);

  /** 客户端重试：服务端已经取过一次并失败（或成功但为空）时，允许用户原地重来，不整页重载。 */
  const retry = React.useCallback(async () => {
    setRetrying(true);
    try {
      const res = await apiClient.getPublicCases();
      if (res.success && Array.isArray(res.data)) {
        setCases(res.data as CaseProject[]);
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

  const hasCases = cases.length > 0;
  const hasFilter = activeFilter !== null;

  const filteredCases = activeFilter ? cases.filter((c) => c.sector === activeFilter) : cases;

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

      {/* 筛选条：无案例或加载失败时不渲染（此时一个筛选按钮都没有，留着只是占位）。
          top-20（80px）= 滚动后 Navbar 的实际高度；此前 top-16 会被压在固定导航栏下面。 */}
      {hasCases && (
        <section className="sticky top-20 z-20 scroll-mt-24 border-b border-zinc-100 bg-white py-6">
          <div className="mx-auto max-w-7xl space-y-4 px-6 lg:px-8">
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('cases.filterLabel')}>
              <button
                type="button"
                onClick={() => setActiveFilter(null)}
                aria-pressed={!hasFilter}
                className={`${chipBase} ${!hasFilter ? chipOn : chipOff}`}>
                {t('cases.allCases')}
              </button>
              {sectorKeys(cases).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveFilter(key)}
                  aria-pressed={activeFilter === key}
                  className={`${chipBase} ${activeFilter === key ? chipOn : chipOff}`}>
                  {sectorLabel(key, t)}
                </button>
              ))}
            </div>

            {/* 计数：只在筛选时出现，让"少了几条"这件事可见 */}
            {hasFilter && (
              <p aria-live="polite" className="text-sm tabular-nums text-zinc-600">
                {t('cases.showingCount', {
                  shown: formatCount(filteredCases.length, lang),
                  total: formatCount(cases.length, lang),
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
                <p className="text-xs tabular-nums text-zinc-500">{t('cases.caseCount', { count: formatCount(cases.length, lang) })}</p>
              )}
            </div>
            <h2 className="text-3xl font-semibold tracking-tight text-zinc-900 md:text-4xl">{t('cases.heading')}</h2>
          </div>

          {/* 加载失败 */}
          {error && !hasCases && (
            <div className="py-20 text-center">
              <Warning size={64} className="mx-auto mb-4 text-zinc-200" />
              <h3 className="mb-2 text-lg font-medium text-zinc-700">{t('cases.errorTitle')}</h3>
              <p className="mb-6 text-zinc-600">{t('cases.errorHint')}</p>
              <button
                type="button"
                onClick={retry}
                disabled={retrying}
                className="btn-primary mx-auto mb-3 disabled:cursor-default disabled:opacity-50">
                {retrying ? t('cases.loading') : t('cases.retry')}
              </button>
              <div>
                <Link href="/contact" className="btn-secondary">{t('cases.contactUs')}</Link>
              </div>
            </div>
          )}

          {/* 暂无数据：与"该行业无案例"分开表述，且没有筛选时不显示"查看全部"（点了没有效果） */}
          {!error && !hasCases && (
            <div className="py-20 text-center">
              <Document size={64} className="mx-auto mb-4 text-zinc-200" />
              <h3 className="mb-2 text-lg font-medium text-zinc-700">{t('cases.emptyTitle')}</h3>
              <p className="mb-6 text-zinc-600">{t('cases.emptyHint')}</p>
              <Link href="/contact" className="btn-primary">{t('cases.contactUs')}</Link>
            </div>
          )}

          {/* 该筛选下无结果 */}
          {hasCases && filteredCases.length === 0 && (
            <div className="py-20 text-center">
              <Document size={64} className="mx-auto mb-4 text-zinc-200" />
              <h3 className="mb-4 text-lg font-medium text-zinc-700">{t('cases.noCasesInFilter')}</h3>
              <button
                type="button"
                onClick={() => setActiveFilter(null)}
                className="btn-primary mx-auto">
                {t('cases.clearFilter')}
              </button>
            </div>
          )}

          {/* 案例网格（lg 断点才分两列；卡片是"图 + 文案"横排，768px 下两列会把 240px 的图
              之外的文案挤到约 60px —— 与新闻页同一处响应式缺陷） */}
          {filteredCases.length > 0 && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {filteredCases.map((c) => {
                const name = caseTitle(c, lang);
                const desc = caseDescription(c, lang);
                return (
                  <article key={c.id} className="group relative overflow-hidden rounded-2xl border border-zinc-100 bg-white transition-shadow duration-300 focus-within:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.12)] hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.08)]">
                    {/* 整卡可点：铺满卡片的空文本 <Link>（可访问名来自 aria-label）。
                        为什么不用"链接包住内容"：读屏会把链接内部的一切都算进链接名，
                        于是标题层级与"整卡可点"两者都要不到；覆盖式链接让 <h3> 保持真标题，
                        整卡命中区与键盘可达性照旧（与新闻页 NewsClient 同一口径）。
                        这里**没有** aria-haspopup：它已经不是弹窗触发器，而是指向详情页的导航。
                        注：这个"覆盖式而非包住内容"的形状由 lib/a11y.test.ts 与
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
