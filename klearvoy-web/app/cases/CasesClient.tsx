'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { apiClient } from '@/lib/api';
import { formatCount } from '@/lib/format';

/**
 * 案例展示页（客户端交互层）。列表数据由服务端 page.tsx 取好后经 props 传入。
 *
 * 本轮修掉的缺陷（详见 docx/案例展示页优化-未完成与待决清单.md）：
 * - 错误文案硬编码中文（`'加载案例失败，请刷新重试'`），其余 9 种语言的访客会看到中文报错，
 *   且"刷新"按钮走 window.location.reload() 会整页重载。现改为走语言包 + 原地重试。
 * - 卡片是带 onClick 的 <div>：键盘完全不可用、读屏不认为可交互，整卡点击区也不足 44px。
 * - 弹窗没有 Escape 关闭、没有焦点管理（打开后焦点留在背景、关闭后不归还）、
 *   关闭按钮是无标签的图标按钮、背景可滚动、也没有 aria-labelledby。
 * - 行业标签在前台硬编码了中英双语文案（sectorLabels），与语言包里的 cases.sectors.* 重复，
 *   且弹窗里直接 `t(cases.sectors.<sector>)` 没有兜底——数据里出现列表外的 sector 时
 *   会把 "cases.sectors.xxx" 这样的 key 字面量渲染给访客。
 * - sectorBg 没有兜底色，未知 sector 会得到 className="undefined"。
 * - 筛选条 sticky top-16 会被固定导航栏压住（导航栏滚动后约 80px）。
 * - 空态把"还没发布任何案例"与"该行业暂无案例"当成同一种，且在没有筛选时也显示
 *   "查看全部案例"按钮（点了没有任何效果）。
 * - 筛选按钮高度约 38px、非激活态灰底灰字对比度不足，且缺 aria-pressed / 分组语义。
 */

export interface CaseProject {
  id: number;
  /** 中文（后端主语言）；titleEn 为空时用它兜底 */
  title: string;
  titleEn?: string | null;
  description?: string | null;
  descriptionEn?: string | null;
  sector: string;
  image?: string | null;
}

interface CasesClientProps {
  /** 服务端取回的已发布案例。取数失败时为空数组。 */
  initialCases: CaseProject[];
  /** 服务端取数失败时的原因（用于区分"没有数据"与"加载失败"）。 */
  initialError?: boolean;
}

/** 后端 CaseEntity 注释里声明的行业口径（office/hotel/hospital/education/residential/retail）。 */
const SECTOR_ORDER = ['office', 'hotel', 'hospital', 'education', 'residential', 'retail'] as const;

/** 行业标签配色；未知 sector 落到中性灰，避免渲染出 className="undefined"。 */
const SECTOR_STYLES: Record<string, string> = {
  office: 'bg-blue-50 text-blue-700',
  hotel: 'bg-amber-50 text-amber-700',
  hospital: 'bg-emerald-50 text-emerald-700',
  education: 'bg-violet-50 text-violet-700',
  residential: 'bg-rose-50 text-rose-700',
  retail: 'bg-cyan-50 text-cyan-700',
};
const SECTOR_STYLE_FALLBACK = 'bg-zinc-100 text-zinc-700';

export default function CasesClient({ initialCases, initialError = false }: CasesClientProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const isZh = lang === 'zh';

  const [cases, setCases] = React.useState<CaseProject[]>(initialCases);
  const [error, setError] = React.useState(initialError);
  const [retrying, setRetrying] = React.useState(false);
  const [activeFilter, setActiveFilter] = React.useState<string | null>(null);
  const [selectedCase, setSelectedCase] = React.useState<CaseProject | null>(null);

  const dialogRef = React.useRef<HTMLDivElement>(null);
  const closeButtonRef = React.useRef<HTMLButtonElement>(null);
  const triggerRef = React.useRef<HTMLElement | null>(null);

  const closeModal = React.useCallback(() => setSelectedCase(null), []);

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

  // 弹窗键盘可达性：Escape 关闭。
  React.useEffect(() => {
    if (!selectedCase) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeModal();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [selectedCase, closeModal]);

  // 弹窗打开期间锁定背景滚动，避免背景跟着滚（视觉上像是两层页面在动）。
  React.useEffect(() => {
    if (!selectedCase) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [selectedCase]);

  // 焦点管理：打开时把焦点移进弹窗（否则读屏与键盘还停在背景文档上），
  // 关闭时归还到触发它的那张卡（否则焦点掉回 <body>，键盘用户要重新 Tab 一遍）。
  React.useEffect(() => {
    if (!selectedCase) return;
    closeButtonRef.current?.focus();
    return () => {
      triggerRef.current?.focus();
      triggerRef.current = null;
    };
  }, [selectedCase]);

  const openCase = (c: CaseProject, trigger: HTMLElement) => {
    triggerRef.current = trigger;
    setSelectedCase(c);
  };

  /** Tab / Shift+Tab 焦点循环，避免键盘用户 Tab 到弹窗背后的页面内容。 */
  const onDialogKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab' || !dialogRef.current) return;
    const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && active === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const getName = (c: CaseProject) => (isZh ? c.title || c.titleEn : c.titleEn || c.title) || '';
  const getDesc = (c: CaseProject) =>
    (isZh ? c.description || c.descriptionEn : c.descriptionEn || c.description) || '';

  /**
   * 行业标签。
   *
   * 注意 i18next 的行为：**key 不存在时它会返回 key 本身**（这里会返回 "cases.sectors.xxx"），
   * 所以不能像元数据那样直接 `t(...)` 就用 —— 那会把 key 字面量渲染给访客（本轮实测复现过）。
   * 数据里出现清单外的行业时，退回原始代码并首字母大写（"logistics" → "Logistics"）。
   */
  const sectorLabel = (sector: string) => {
    if (!sector) return '';
    const key = `cases.sectors.${sector}`;
    const translated = t(key);
    if (translated !== key) return translated;
    return sector.charAt(0).toUpperCase() + sector.slice(1);
  };
  const sectorStyle = (sector: string) => SECTOR_STYLES[sector] ?? SECTOR_STYLE_FALLBACK;

  // 筛选按钮：以固定顺序的行业为准，再补上数据里出现、但不在固定清单里的新行业 ——
  // 否则后台新增一个行业后，前台既看不到它的筛选项、也无法把列表收窄到它。
  // 这里刻意不用 useMemo：过滤数组本身很便宜，而把"数据里出现过的行业"折进依赖数组
  // 反而容易写出漏依赖的缓存 Bug。
  const dataSectors = Array.from(new Set(cases.map((c) => c.sector).filter(Boolean)));
  const filterKeys: string[] = [
    ...SECTOR_ORDER,
    ...dataSectors.filter((s) => !(SECTOR_ORDER as readonly string[]).includes(s)),
  ];

  const filteredCases = activeFilter ? cases.filter((c) => c.sector === activeFilter) : cases;
  const hasCases = cases.length > 0;
  const hasFilter = activeFilter !== null;

  /** 当前打开的案例在（已筛选的）列表里的序号，用于弹窗里的位置播报。 */
  const selectedIndex = selectedCase ? filteredCases.findIndex((c) => c.id === selectedCase.id) : -1;

  const chipBase = 'min-h-11 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer';
  const chipOn = 'bg-zinc-900 text-white';
  const chipOff = 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200';

  return (
    <div className="min-h-screen bg-white">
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
              {filterKeys.map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveFilter(key)}
                  aria-pressed={activeFilter === key}
                  className={`${chipBase} ${activeFilter === key ? chipOn : chipOff}`}>
                  {sectorLabel(key)}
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
              <svg aria-hidden="true" className="mx-auto mb-4 h-16 w-16 text-zinc-200" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" /></svg>
              <h3 className="mb-2 text-lg font-medium text-zinc-700">{t('cases.errorTitle')}</h3>
              <p className="mb-6 text-zinc-600">{t('cases.errorHint')}</p>
              <button
                type="button"
                onClick={retry}
                disabled={retrying}
                className="mx-auto mb-3 inline-flex min-h-11 cursor-pointer items-center rounded-2xl bg-zinc-900 px-8 py-3 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:cursor-default disabled:opacity-50">
                {retrying ? t('cases.loading') : t('cases.retry')}
              </button>
              <div>
                <Link href="/contact" className="inline-flex min-h-11 items-center rounded-2xl border border-zinc-200 px-8 py-3 text-sm font-medium text-zinc-900 transition-colors hover:bg-zinc-50">{t('cases.contactUs')}</Link>
              </div>
            </div>
          )}

          {/* 暂无数据：与"该行业无案例"分开表述，且没有筛选时不显示"查看全部"（点了没有效果） */}
          {!error && !hasCases && (
            <div className="py-20 text-center">
              <svg aria-hidden="true" className="mx-auto mb-4 h-16 w-16 text-zinc-200" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
              <h3 className="mb-2 text-lg font-medium text-zinc-700">{t('cases.emptyTitle')}</h3>
              <p className="mb-6 text-zinc-600">{t('cases.emptyHint')}</p>
              <Link href="/contact" className="inline-flex min-h-11 items-center rounded-2xl bg-zinc-900 px-8 py-3 text-sm font-medium text-white transition-colors hover:bg-zinc-800">{t('cases.contactUs')}</Link>
            </div>
          )}

          {/* 该筛选下无结果 */}
          {hasCases && filteredCases.length === 0 && (
            <div className="py-20 text-center">
              <svg aria-hidden="true" className="mx-auto mb-4 h-16 w-16 text-zinc-200" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
              <h3 className="mb-4 text-lg font-medium text-zinc-700">{t('cases.noCasesInFilter')}</h3>
              <button
                type="button"
                onClick={() => setActiveFilter(null)}
                className="mx-auto inline-flex min-h-11 cursor-pointer items-center rounded-2xl bg-zinc-900 px-8 py-3 text-sm font-medium text-white transition-colors hover:bg-zinc-800">
                {t('cases.clearFilter')}
              </button>
            </div>
          )}

          {/* 案例网格（lg 断点才分两列；卡片是"图 + 文案"横排，768px 下两列会把 240px 的图
              之外的文案挤到约 60px —— 与新闻页同一处响应式缺陷） */}
          {filteredCases.length > 0 && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {filteredCases.map((c) => {
                const name = getName(c);
                const desc = getDesc(c);
                return (
                  <article key={c.id} className="group overflow-hidden rounded-2xl border border-zinc-100 bg-white transition-shadow duration-300 focus-within:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.12)] hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.08)]">
                    {/* 卡片主体是真正的 <button>：此前是带 onClick 的 <div>，键盘完全不可用。
                        可点击范围收敛到卡片主体（没有嵌套交互元素），命中区远超 44px。 */}
                    <button
                      type="button"
                      onClick={(e) => openCase(c, e.currentTarget)}
                      aria-haspopup="dialog"
                      aria-label={t('cases.viewDetailsLabel', { name })}
                      className="flex w-full cursor-pointer flex-col text-start sm:flex-row">
                      <div className="relative h-56 w-full shrink-0 overflow-hidden bg-zinc-50 sm:h-auto sm:w-60">
                        {c.image ? (
                          <Image src={c.image} alt={name} fill className="object-cover transition-transform duration-500 group-hover:scale-105" sizes="(min-width: 640px) 240px, 100vw" quality={85} loading="lazy" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center">
                            <svg aria-hidden="true" className="h-12 w-12 text-zinc-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                          </div>
                        )}
                        <div className="absolute start-3 top-3">
                          <span className={`inline-block rounded-lg px-2.5 py-1 text-xs font-medium ${sectorStyle(c.sector)}`}>{sectorLabel(c.sector)}</span>
                        </div>
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col justify-center p-6">
                        <h3 className="mb-2 text-lg font-semibold text-zinc-900">{name}</h3>
                        {desc && <p className="mb-4 line-clamp-3 text-sm leading-relaxed text-zinc-600">{desc}</p>}
                        <span className="inline-flex items-center gap-1 text-sm font-medium text-zinc-700 transition-colors group-hover:text-zinc-900">
                          {t('cases.viewDetails')}
                          <svg aria-hidden="true" className="h-4 w-4 rtl:rotate-180 transition-transform group-hover:translate-x-1 rtl:group-hover:-translate-x-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                        </span>
                      </div>
                    </button>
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
            <Link href="/contact" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-zinc-900 px-8 py-4 text-sm font-semibold text-white transition-all hover:bg-zinc-800 active:scale-[0.98]">{t('cases.contactUs')} <svg aria-hidden="true" className="h-4 w-4 rtl:rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg></Link>
            <Link href="/products" className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-zinc-200 px-8 py-4 text-sm font-semibold text-zinc-900 transition-all hover:bg-zinc-100">{t('cases.browseProducts')}</Link>
          </div>
        </div>
      </section>

      {/* 弹窗 */}
      {selectedCase && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="case-dialog-title"
          onClick={closeModal}>
          <div
            ref={dialogRef}
            onKeyDown={onDialogKeyDown}
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white"
            onClick={(e) => e.stopPropagation()}>
            <div className="relative h-72 md:h-96">
              {selectedCase.image ? (
                <Image src={selectedCase.image} alt={t('cases.imageN', { name: getName(selectedCase) })} fill className="rounded-t-2xl object-cover" sizes="(min-width: 768px) 768px, 100vw" />
              ) : (
                <div className="flex h-full w-full items-center justify-center rounded-t-2xl bg-zinc-100">
                  <svg aria-hidden="true" className="h-16 w-16 text-zinc-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                </div>
              )}
              <button
                ref={closeButtonRef}
                type="button"
                onClick={closeModal}
                aria-label={t('cases.closeDialog')}
                className="absolute end-4 top-4 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80">
                <svg aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
              <div className="absolute bottom-4 start-4">
                <span className={`inline-block rounded-lg px-3 py-1 text-xs font-medium ${sectorStyle(selectedCase.sector)}`}>
                  {sectorLabel(selectedCase.sector)}
                </span>
              </div>
            </div>
            <div className="p-8">
              <h2 id="case-dialog-title" className="mb-4 text-2xl font-semibold tracking-tight text-zinc-900">{getName(selectedCase)}</h2>
              {selectedIndex >= 0 && filteredCases.length > 1 && (
                <p className="sr-only">
                  {t('cases.caseMeta', {
                    index: formatCount(selectedIndex + 1, lang),
                    total: formatCount(filteredCases.length, lang),
                  })}
                </p>
              )}
              <p className="mb-6 leading-relaxed text-zinc-600">{getDesc(selectedCase)}</p>
              <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row">
                <button type="button" onClick={closeModal} className="inline-flex min-h-11 cursor-pointer items-center justify-center px-6 py-3 text-sm font-medium text-zinc-600 transition-colors hover:text-zinc-900">{t('cases.close')}</button>
                    {/* type=project 让联系表单把"咨询类型"预选为产品咨询。
                        此前只传 subject（且旧实现在联系页靠嗅探中文文案判断类型），英文页面也命中不了，
                        等于这条预填链路从来没有真正生效过。 */}
                    <Link
                      href={`/contact?type=project&subject=${encodeURIComponent(t('contact.subjects.inquiry'))}&message=${encodeURIComponent(t('cases.inquireMessage', { name: getName(selectedCase), sector: sectorLabel(selectedCase.sector) }))}`}
                      className="inline-flex min-h-11 items-center justify-center rounded-2xl bg-zinc-900 px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-zinc-800">{t('cases.inquireSimilarProject')}</Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
