'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import type { ProductResponse } from '@/lib/api';
import {
  dictOptionLabel,
  productDisplayName,
  productsFilterPath,
  seriesDisplayName,
  seriesKeyFromGroup,
  type DictOption,
  type ProductsFilter,
  type SeriesItem,
} from '@/lib/catalog';
import { isProductSearchTooLong, PRODUCT_SEARCH_MAX_LENGTH } from '@/lib/product-search-limit';
import { DEFAULT_PRODUCT_SORT, PRODUCT_SORT_OPTIONS, isInvertedSizeRange } from '@/lib/products-query';
import { formatCount } from '@/lib/format';
import ProductCard, { productCardGridClassName } from '@/components/products/ProductCard';
import CtaBand from '@/components/layout/CtaBand';
import Pagination from '@/components/list/Pagination';
import { ChevronDown, Cube, MagnifyingGlass, Sliders, Warning, XMark } from '@/components/icons';

const fadeIn = { initial: { opacity: 0, y: 20 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-40px' }, transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] as const } };

/** "更多筛选"面板的 id：按钮的 `aria-controls` 必须与它一致（同 Navbar 的 `mobile-menu` 写法）。 */
const MORE_FILTERS_PANEL_ID = 'products-more-filters';

/** 尺寸区间在次要筛选清单里的占位键：两个端点只算**一个**筛选条件。 */
const SIZE_FILTER_KEY = 'size';

/** 尺寸颠倒时表单下提示的 id，供两个输入框的 `aria-describedby` 指向。 */
const SIZE_RANGE_ERROR_ID = 'products-size-range-error';

interface ProductsClientProps {
  products: ProductResponse[];
  totalElements: number;
  totalPages: number;
  /** 当前页码（**1 起**，与 URL `?page=` 同口径；服务端已把后端 0 起 index 转成 1 起）。 */
  page: number;
  search: string;
  /** 已采用的类目代码（字典里没有时为 null）。 */
  activeCategory: string | null;
  /** 已采用的风格系列代码。 */
  activeStyle: string | null;
  /** 已解析的当前结构系列 slug（解析不到时为 null）。 */
  activeSeries: string | null;
  /** 已采用的材质代码（多值）。 */
  activeMaterial: string[];
  /** 已采用的表面处理代码（多值）。 */
  activeFinish: string[];
  /** 已采用的安装方式代码（多值）。 */
  activeInstall: string[];
  /** 已采用的尺寸下限（mm）。 */
  activeSizeMin: number | null;
  /** 已采用的尺寸上限（mm）。 */
  activeSizeMax: number | null;
  /** 当前排序键（白名单内，见 PRODUCT_SORT_OPTIONS）。 */
  sort: string;
  /** 类目筛选选项（来自 `GET /api/product-categories`）。 */
  categoryOptions: DictOption[];
  /** 风格系列筛选选项（来自 `GET /api/product-styles`）。 */
  styleOptions: DictOption[];
  /** 结构系列筛选选项（来自 `GET /api/series`）。 */
  seriesOptions: SeriesItem[];
  /** 材质筛选选项（来自 `GET /api/materials`）。 */
  materialOptions: DictOption[];
  /** 表面处理筛选选项（来自 `GET /api/surface-finishes`）。 */
  finishOptions: DictOption[];
  /** 安装方式筛选选项（来自 `GET /api/installation-methods`）。 */
  installOptions: DictOption[];
  /** 搜索原文超过上限。沿用取数失败的错误态，文案改为长度说明。 */
  searchTooLong?: boolean;
  fetchError?: string;
}

/**
 * 产品列表页（客户端视图）。
 *
 * **URL 是唯一状态源**：筛选 / 搜索 / 排序 / 页码全部从地址栏来（服务端组件解析后经 props 下发），
 * 交互走**真实导航**（`router.push`）改写 URL → 服务端重新取数。因此浏览器前进/后退天然可用，
 * 页面状态与 URL 不可能不一致。
 *
 * 七个筛选维度：类目 / 结构系列 / 风格系列 / 材质 / 表面处理 / 安装方式 / 尺寸区间。
 * 单值维度（类目/结构系列/风格系列）点选即替换、点"All"清除；多值维度（材质/表面处理/安装方式）
 * **点选切换**（再点取消），拼进 URL 时用逗号分隔（口径见 `lib/catalog.ts#productsFilterPath`）。
 */
export default function ProductsClient({
  products,
  totalElements,
  totalPages,
  page,
  search,
  activeCategory,
  activeStyle,
  activeSeries,
  activeMaterial,
  activeFinish,
  activeInstall,
  activeSizeMin,
  activeSizeMax,
  sort,
  categoryOptions,
  styleOptions,
  seriesOptions,
  materialOptions,
  finishOptions,
  installOptions,
  searchTooLong = false,
  fetchError,
}: ProductsClientProps) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const lang = i18n.language;

  // 次要筛选（6 维）：结构系列 / 风格系列 / 材质 / 表面处理 / 安装方式 / 尺寸区间。
  // 这里是这 6 维的**唯一一份清单**：折叠状态、按钮徽标计数、hasFilters 全部由它派生。
  // 此前同一份清单被抄了三遍（折叠初值 / secondaryFilterCount / hasFilters），加一个维度
  // 要改三处，漏改一处就是"徽标显示有筛选、页面却不认"这种不报错的静默不一致。
  const secondaryFilterValues: string[] = [
    ...(activeSeries !== null ? [activeSeries] : []),
    ...(activeStyle !== null ? [activeStyle] : []),
    ...activeMaterial,
    ...activeFinish,
    ...activeInstall,
    // 尺寸区间两个端点算一个条件（用户视角是"一个尺寸范围"，徽标也只该 +1）。
    ...(activeSizeMin !== null || activeSizeMax !== null ? [SIZE_FILTER_KEY] : []),
  ];
  const secondaryFilterCount = secondaryFilterValues.length;

  // 折叠状态：**用户手动开合过就听用户的，没操作过就跟随 URL**（URL 带次要筛选时展开，
  // 让用户一眼看到上下文）。不能把初值算进 `useState(...)`：那只会求值一次，而筛选是
  // 软导航改 URL——同一个组件实例不会重新挂载，于是"从带次要筛选的 URL 返回到不带筛选的
  // URL"（或反过来）时，面板展开状态会与 URL 不一致：徽标显示 2 却收着、或空面板一直敞着。
  const [userToggledMoreFilters, setUserToggledMoreFilters] = useState<boolean | null>(null);
  const showMoreFilters = userToggledMoreFilters ?? secondaryFilterCount > 0;
  /** 表单刚提交了颠倒区间（此时不改 URL）。URL 自己带颠倒区间时另见 `showSizeRangeError`。 */
  const [sizeRangeError, setSizeRangeError] = useState(false);
  /** 首屏也要显示说明：`?sizeMin=200&sizeMax=10` 不会经过提交回调。 */
  const showSizeRangeError = sizeRangeError || isInvertedSizeRange(activeSizeMin, activeSizeMax);

  // 字典项 → chips（键用于 URL，显示名按当前语言取）。
  const categoryChips = categoryOptions.map((option) => ({ key: option.code, label: dictOptionLabel(option, lang) }));
  const styleChips = styleOptions.map((option) => ({ key: option.code, label: dictOptionLabel(option, lang) }));
  const seriesChips = seriesOptions
    .map((option) => ({ key: seriesKeyFromGroup(option), label: seriesDisplayName(option, lang) }))
    .filter((chip) => chip.key !== '' && chip.label !== '');
  const materialChips = materialOptions.map((option) => ({ key: option.code, label: dictOptionLabel(option, lang) }));
  const finishChips = finishOptions.map((option) => ({ key: option.code, label: dictOptionLabel(option, lang) }));
  const installChips = installOptions.map((option) => ({ key: option.code, label: dictOptionLabel(option, lang) }));

  /**
   * 当前筛选状态（除 `page` 外全带），供所有链接/跳转共用。
   * `sort` 为默认值时省略（保持 URL 干净）。
   */
  const baseFilter: ProductsFilter = {
    category: activeCategory,
    style: activeStyle,
    series: activeSeries,
    material: activeMaterial,
    finish: activeFinish,
    install: activeInstall,
    sizeMin: activeSizeMin,
    sizeMax: activeSizeMax,
    search,
    sort: sort === DEFAULT_PRODUCT_SORT ? null : sort,
  };

  /**
   * 生成一个筛选/分页链接：默认**回到第 1 页**（换筛选后停在新结果集里不存在的页码是静默漏数据），
   * 分页链接通过 `over.page` 显式覆盖。
   */
  const hrefFor = (over: Partial<ProductsFilter> = {}) =>
    productsFilterPath({ ...baseFilter, page: null, ...over });

  /** 走真实导航改写 URL（搜索、排序、尺寸区间用）。 */
  const go = (over: Partial<ProductsFilter>) => router.push(hrefFor(over));

  /** 多值维度切换：已选则移除、未选则追加（保序）。 */
  const toggleCode = (codes: string[], code: string): string[] =>
    codes.includes(code) ? codes.filter((existing) => existing !== code) : [...codes, code];

  const submitSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get('search');
    const raw = typeof value === 'string' ? value : '';
    // 超长按原文放进 URL，交给服务端在发请求前拦住。先 trim 会把空格垫长放行，slice 会悄悄换词。
    go({ search: isProductSearchTooLong(raw) ? raw : raw.trim() });
  };

  /** 尺寸输入 → 非负数值；空/非法 → null（= 该端点不生效）。 */
  const sizeValue = (value: FormDataEntryValue | null): number | null => {
    if (typeof value !== 'string' || value.trim() === '') return null;
    const num = Number(value);
    return Number.isFinite(num) && num >= 0 ? num : null;
  };

  const submitSize = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const sizeMin = sizeValue(data.get('sizeMin'));
    const sizeMax = sizeValue(data.get('sizeMax'));
    // 两端都填了且下限大于上限：查询必空。不改 URL，也不对调两个数（用户输入保持原样）。
    // 只填一端、或两端相等，仍按原样提交。
    if (isInvertedSizeRange(sizeMin, sizeMax)) {
      setSizeRangeError(true);
      return;
    }
    setSizeRangeError(false);
    go({ sizeMin, sizeMax });
  };

  const handleCustomize = (product: ProductResponse) => {
    const name = productDisplayName(product, lang);
    // type=custom 显式声明预填类型：联系页此前靠嗅探预填文案里的"定制"/"Customize"判断，
    // 其余 9 种语言的访客一律命中不了（详见 app/contact/ContactClient.tsx 的注释）。
    router.push(`/contact?type=custom&subject=${encodeURIComponent(t('contact.subjects.custom'))}&message=${encodeURIComponent(t('products.customizeMessage', { name, code: product.companyCode }))}`);
  };

  const hasFilters = activeCategory !== null || search !== '' || secondaryFilterCount > 0;
  const showError = (Boolean(fetchError) || searchTooLong) && products.length === 0;
  const showNoResults = !fetchError && !searchTooLong && products.length === 0 && hasFilters;
  const showEmpty = !fetchError && !searchTooLong && products.length === 0 && !hasFilters;

  const chipBase = 'inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-2xl border px-4 py-2.5 font-display text-xs font-medium transition-colors';
  const chipOn = 'border-accent bg-[var(--accent-soft)] text-accent-deep';
  // 非激活态从 bg-zinc-50/text-zinc-600 提到 zinc-100/zinc-700：灰底灰字在浅色下对比度不足。
  const chipOff = 'border-[var(--border)] bg-white text-[var(--slate)] hover:border-accent hover:text-accent-deep';

  // 已选值 → 显示名（用于"分项清除"区）。
  const labelFor = (chips: { key: string; label: string }[], key: string) =>
    chips.find((chip) => chip.key === key)?.label ?? key;
  const activeMaterialLabels = activeMaterial.map((code) => labelFor(materialChips, code));
  const activeFinishLabels = activeFinish.map((code) => labelFor(finishChips, code));
  const activeInstallLabels = activeInstall.map((code) => labelFor(installChips, code));
  const sizeLabel =
    activeSizeMin !== null || activeSizeMax !== null
      ? `${activeSizeMin ?? ''}–${activeSizeMax ?? ''} mm`
      : '';

  const clearLinkClass =
    'inline-flex min-h-11 items-center gap-1.5 rounded-2xl text-sm font-medium text-zinc-700 underline underline-offset-4 hover:text-zinc-900';

  return (
    <div className="min-h-dvh bg-white">
      {/* Hero — left aligned */}
      <section className="relative flex min-h-[min(340px,62svh)] items-center overflow-hidden bg-ink">
        <div className="absolute inset-0">
          {/* 纯装饰：标题已在 <h1> 里，alt 留空避免读屏重复念一遍。 */}
          <Image src="/assets/images/products/engineering-solution-scene.png" alt="" fill className="object-cover opacity-50" preload sizes="100vw" quality={85} />
          <div className="absolute inset-0 bg-gradient-to-r rtl:bg-gradient-to-l from-ink via-ink/60 to-ink/25" />
        </div>
        <div className="relative z-10 mx-auto w-full max-w-7xl px-6 py-16 lg:px-8 lg:py-hero">
          <span aria-hidden="true" className="mb-5 block h-[3px] w-9 rounded-full bg-accent" />
          <h1 className="text-h1 text-white">{t('products.title')}</h1>
          <p className="mt-4 max-w-2xl text-body-sm text-white/80 md:text-body">{t('products.metaDescription')}</p>
        </div>
      </section>

      {/* Filter bar：类目导航 + 更多筛选。
          top-nav = 滚动后 Navbar 的高度（由 globals.css 的 --nav-height 提供，现为 py-3 + h-14 = 80px）；
          此前硬编码 top-20（80px），导航一改高就会四处漂移。筛选条被压在固定导航栏下面的历史问题即由此而来。 */}
      <section className="sticky top-nav z-20 scroll-mt-24 border-b border-[var(--border-soft)] bg-[var(--surface)] py-4">
        <div className="mx-auto max-w-7xl space-y-4 px-6 lg:px-8">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1 space-y-3">
          {/* 类目 chips（来自 GET /api/product-categories）*/}
          {categoryChips.length > 0 && (
            <div className="-mx-6 flex flex-nowrap items-center gap-2 overflow-x-auto px-6 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:mx-0 lg:px-0" role="group" aria-label={t('products.category')}>
              <span className="me-1 shrink-0 text-caption font-medium uppercase tracking-[0.2em] text-zinc-500">{t('products.category')}</span>
              <Link href={hrefFor({ category: null })} aria-current={activeCategory === null ? 'true' : undefined} className={`${chipBase} ${activeCategory === null ? chipOn : chipOff}`}>
                {t('products.allProducts')}
              </Link>
              {categoryChips.map((c) => (
                <Link key={c.key} href={hrefFor({ category: c.key })} aria-current={activeCategory === c.key ? 'true' : undefined} className={`${chipBase} ${activeCategory === c.key ? chipOn : chipOff}`}>
                  {c.label}
                </Link>
              ))}
            </div>
          )}

          {/* "更多筛选" 折叠开关：结构系列 / 风格系列 / 材质 / 表面处理 / 安装方式 / 尺寸区间。
              有激活的次要筛选时按钮带徽标，让用户知道"里面有东西在筛"。 */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setUserToggledMoreFilters(!showMoreFilters)}
              aria-expanded={showMoreFilters}
              aria-controls={MORE_FILTERS_PANEL_ID}
              className="inline-flex min-h-11 items-center gap-2 rounded-2xl border border-[var(--border)] bg-white px-4 py-2.5 font-display text-xs font-medium text-[var(--slate)] transition-colors hover:border-accent hover:text-accent-deep"
            >
              <Sliders size={16} />
              {t('products.moreFilters')}
              {secondaryFilterCount > 0 && (
                <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-zinc-900 px-1.5 text-xs font-semibold tabular-nums text-white">
                  {secondaryFilterCount}
                </span>
              )}
              <ChevronDown size={14} className={`transition-transform ${showMoreFilters ? 'rotate-180' : ''}`} />
            </button>
          </div>
          </div>

              <form role="search" onSubmit={submitSearch} className="flex w-full flex-row items-center gap-2 lg:w-auto lg:shrink-0">
                <label htmlFor="products-search" className="sr-only font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)] sm:not-sr-only">
                  {t('products.searchLabel')}
                </label>
                <div className="relative min-w-0 flex-1 sm:w-80 sm:flex-none">
                  <MagnifyingGlass size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <input
                    key={search}
                    id="products-search"
                    name="search"
                    type="search"
                    defaultValue={search}
                    maxLength={PRODUCT_SEARCH_MAX_LENGTH}
                    placeholder={t('products.searchPlaceholder')}
                    className="min-h-11 w-full rounded-full border border-[var(--border)] bg-white ps-9 pe-3 text-sm text-ink placeholder:text-zinc-500"
                  />
                </div>
                <button type="submit" className="btn-primary shrink-0 rounded-full" aria-label={t('products.searchSubmit')}>{t('products.searchSubmit')}</button>
              </form>
          </div>
        </div>
      </section>

      {/* 更多筛选面板刻意不吸顶：手机上展开后 6 个维度 + 尺寸表单会让粘性区超过半屏，
          把产品网格完全挤出视口，用户筛完看不到结果。面板下沉为普通文档流区块；
          窄屏给 max-h-[45vh] 内部滚动，展开时下面的结果仍然可见。 */}
      {showMoreFilters && (
        <section className="border-b border-[var(--border-soft)] bg-[var(--surface)]">
          <div id={MORE_FILTERS_PANEL_ID} className="mx-auto max-w-7xl space-y-3 px-6 pb-4 pt-1 lg:px-8 max-h-[45vh] overflow-y-auto md:max-h-none md:overflow-visible">
              {/* 结构系列 chips（来自 GET /api/series）*/}
              {seriesChips.length > 0 && (
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('products.filterSeriesLabel')}>
                  <span className="me-1 text-caption font-medium uppercase tracking-[0.2em] text-zinc-500">{t('products.filterSeriesLabel')}</span>
                  <Link href={hrefFor({ series: null })} aria-current={activeSeries === null ? 'true' : undefined} className={`${chipBase} ${activeSeries === null ? chipOn : chipOff}`}>
                    {t('products.allProducts')}
                  </Link>
                  {seriesChips.map((s) => (
                    <Link key={s.key} href={hrefFor({ series: s.key })} aria-current={activeSeries === s.key ? 'true' : undefined} className={`${chipBase} ${activeSeries === s.key ? chipOn : chipOff}`}>
                      {s.label}
                    </Link>
                  ))}
                </div>
              )}

              {/* 风格系列 chips（来自 GET /api/product-styles）*/}
              {styleChips.length > 0 && (
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('products.style')}>
                  <span className="me-1 text-caption font-medium uppercase tracking-[0.2em] text-zinc-500">{t('products.style')}</span>
                  <Link href={hrefFor({ style: null })} aria-current={activeStyle === null ? 'true' : undefined} className={`${chipBase} ${activeStyle === null ? chipOn : chipOff}`}>
                    {t('products.allProducts')}
                  </Link>
                  {styleChips.map((s) => (
                    <Link key={s.key} href={hrefFor({ style: s.key })} aria-current={activeStyle === s.key ? 'true' : undefined} className={`${chipBase} ${activeStyle === s.key ? chipOn : chipOff}`}>
                      {s.label}
                    </Link>
                  ))}
                </div>
              )}

              {/* 材质 chips（多选；值用后端材质码，不是显示名）*/}
              {materialChips.length > 0 && (
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('products.material')}>
                  <span className="me-1 text-caption font-medium uppercase tracking-[0.2em] text-zinc-500">{t('products.material')}</span>
                  <Link href={hrefFor({ material: null })} aria-current={activeMaterial.length === 0 ? 'true' : undefined} className={`${chipBase} ${activeMaterial.length === 0 ? chipOn : chipOff}`}>
                    {t('products.allProducts')}
                  </Link>
                  {materialChips.map((m) => (
                    <Link key={m.key} href={hrefFor({ material: toggleCode(activeMaterial, m.key) })} aria-current={activeMaterial.includes(m.key) ? 'true' : undefined} className={`${chipBase} ${activeMaterial.includes(m.key) ? chipOn : chipOff}`}>
                      {m.label}
                    </Link>
                  ))}
                </div>
              )}

              {/* 表面处理 chips（多选）*/}
              {finishChips.length > 0 && (
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('products.finish')}>
                  <span className="me-1 text-caption font-medium uppercase tracking-[0.2em] text-zinc-500">{t('products.finish')}</span>
                  <Link href={hrefFor({ finish: null })} aria-current={activeFinish.length === 0 ? 'true' : undefined} className={`${chipBase} ${activeFinish.length === 0 ? chipOn : chipOff}`}>
                    {t('products.allProducts')}
                  </Link>
                  {finishChips.map((f) => (
                    <Link key={f.key} href={hrefFor({ finish: toggleCode(activeFinish, f.key) })} aria-current={activeFinish.includes(f.key) ? 'true' : undefined} className={`${chipBase} ${activeFinish.includes(f.key) ? chipOn : chipOff}`}>
                      {f.label}
                    </Link>
                  ))}
                </div>
              )}

              {/* 安装方式 chips（多选）*/}
              {installChips.length > 0 && (
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('productDetail.installation')}>
                  <span className="me-1 text-caption font-medium uppercase tracking-[0.2em] text-zinc-500">{t('productDetail.installation')}</span>
                  <Link href={hrefFor({ install: null })} aria-current={activeInstall.length === 0 ? 'true' : undefined} className={`${chipBase} ${activeInstall.length === 0 ? chipOn : chipOff}`}>
                    {t('products.allProducts')}
                  </Link>
                  {installChips.map((c) => (
                    <Link key={c.key} href={hrefFor({ install: toggleCode(activeInstall, c.key) })} aria-current={activeInstall.includes(c.key) ? 'true' : undefined} className={`${chipBase} ${activeInstall.includes(c.key) ? chipOn : chipOff}`}>
                      {c.label}
                    </Link>
                  ))}
                </div>
              )}

              {/* 尺寸区间（mm，按变体长度）*/}
              <form onSubmit={submitSize} className="flex flex-wrap items-center gap-2" aria-label={t('products.sizeRangeLabel')}>
                <span className="me-1 text-caption font-medium uppercase tracking-[0.2em] text-zinc-500">{t('products.sizeRangeLabel')}</span>
                <input
                  key={`sizeMin-${activeSizeMin ?? ''}`}
                  name="sizeMin"
                  type="number"
                  min={0}
                  inputMode="numeric"
                  defaultValue={activeSizeMin ?? ''}
                  placeholder={t('products.sizeMinPlaceholder')}
                  aria-label={t('products.sizeMinLabel')}
                  aria-invalid={showSizeRangeError || undefined}
                  aria-describedby={showSizeRangeError ? SIZE_RANGE_ERROR_ID : undefined}
                  className="min-h-11 w-28 rounded-2xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 placeholder:text-zinc-500"
                />
                <span aria-hidden="true" className="text-zinc-500">–</span>
                <input
                  key={`sizeMax-${activeSizeMax ?? ''}`}
                  name="sizeMax"
                  type="number"
                  min={0}
                  inputMode="numeric"
                  defaultValue={activeSizeMax ?? ''}
                  placeholder={t('products.sizeMaxPlaceholder')}
                  aria-label={t('products.sizeMaxLabel')}
                  aria-invalid={showSizeRangeError || undefined}
                  aria-describedby={showSizeRangeError ? SIZE_RANGE_ERROR_ID : undefined}
                  className="min-h-11 w-28 rounded-2xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 placeholder:text-zinc-500"
                />
                <button type="submit" className="btn-secondary">{t('products.sizeApply')}</button>
              </form>
              {showSizeRangeError && (
                <p id={SIZE_RANGE_ERROR_ID} role="alert" className="text-sm text-[var(--danger)]">
                  {t('products.sizeRangeOrder')}
                </p>
              )}
          </div>
        </section>
      )}

      {/* 产品竖卡网格：手机 1 列、窄屏 2 列、桌面 3 列（样卡 v4）。横卡再排多列会把图和文案挤在一起。 */}
      <section className="bg-white py-section-list">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          {/* 标题行：左标题，右侧"显示 X/Y 款 + 排序"。搜索已放在筛选条，空结果时仍可用。 */}
          <div className="mb-8 flex flex-col gap-4 border-b border-[var(--border-soft)] pb-6 lg:flex-row lg:items-end lg:justify-between">
            <h2 className="text-h2 text-ink md:text-h2-lg">{t('products.heading')}</h2>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
              {products.length > 0 && (
                <div className="flex shrink-0 flex-wrap items-center gap-3">
                  <p aria-live="polite" className="text-sm tabular-nums text-zinc-600">
                    {t('products.showing', {
                      shown: formatCount(products.length, lang),
                      total: formatCount(totalElements, lang),
                    })}
                  </p>
                  <div className="flex items-center gap-2">
                    <label htmlFor="products-sort" className="text-caption font-medium uppercase tracking-[0.2em] text-zinc-500">
                      {t('products.sortLabel')}
                    </label>
                    <select
                      id="products-sort"
                      value={sort}
                      onChange={(event) => go({ sort: event.target.value })}
                      className="min-h-11 rounded-2xl border border-zinc-200 bg-white px-3 pe-8 text-sm text-zinc-900"
                    >
                      {PRODUCT_SORT_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {t(`products.sort_${option.value}`)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 分项清除：允许只撤掉其中一个条件。 */}
          {products.length > 0 && hasFilters && (
            <div className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-2">
              {activeCategory && (
                <Link href={hrefFor({ category: null })} className={clearLinkClass} aria-label={t('products.clearCategory')}>
                  {labelFor(categoryChips, activeCategory)}
                  <XMark size={14} />
                </Link>
              )}
              {activeSeries && (
                <Link href={hrefFor({ series: null })} className={clearLinkClass} aria-label={t('products.clearSeries')}>
                  {labelFor(seriesChips, activeSeries)}
                  <XMark size={14} />
                </Link>
              )}
              {activeStyle && (
                <Link href={hrefFor({ style: null })} className={clearLinkClass} aria-label={t('products.clearStyle')}>
                  {labelFor(styleChips, activeStyle)}
                  <XMark size={14} />
                </Link>
              )}
              {activeMaterialLabels.length > 0 && (
                <Link href={hrefFor({ material: null })} className={clearLinkClass} aria-label={t('products.clearMaterial')}>
                  {activeMaterialLabels.join(' · ')}
                  <XMark size={14} />
                </Link>
              )}
              {activeFinishLabels.length > 0 && (
                <Link href={hrefFor({ finish: null })} className={clearLinkClass} aria-label={t('products.clearFinish')}>
                  {activeFinishLabels.join(' · ')}
                  <XMark size={14} />
                </Link>
              )}
              {activeInstallLabels.length > 0 && (
                <Link href={hrefFor({ install: null })} className={clearLinkClass} aria-label={t('products.clearInstall')}>
                  {activeInstallLabels.join(' · ')}
                  <XMark size={14} />
                </Link>
              )}
              {sizeLabel !== '' && (
                <Link href={hrefFor({ sizeMin: null, sizeMax: null })} className={clearLinkClass} aria-label={t('products.clearSize')}>
                  {sizeLabel}
                  <XMark size={14} />
                </Link>
              )}
              {search !== '' && (
                <Link href={hrefFor({ search: null })} className={clearLinkClass} aria-label={t('products.clearSearch')}>
                  {search}
                  <XMark size={14} />
                </Link>
              )}
              <Link href="/products" className="inline-flex min-h-11 items-center rounded-2xl text-sm font-medium text-zinc-500 underline underline-offset-4 hover:text-zinc-900">
                {t('products.clearFilters')}
              </Link>
            </div>
          )}

          {/* Error：重试走 `router.refresh()`（重跑服务端组件），不整页重载、不丢当前筛选。
              此前这里只有"联系我们"一条出口 —— 后端抖一下就再也回不到产品列表，
              而 `/products` 是转化入口页，恢复路径缺失的代价比新闻/案例页更高。 */}
          {showError && (
            <div className="py-20 text-center">
              <Warning size={64} className="mx-auto mb-4 text-zinc-200" />
              <h3 className={`text-lg font-medium text-zinc-700 ${searchTooLong ? 'mb-6' : 'mb-2'}`}>
                {searchTooLong ? t('products.searchTooLong') : t('products.loadError')}
              </h3>
              {!searchTooLong && <p className="mb-6 text-zinc-600">{t('products.loadErrorHint')}</p>}
              <button type="button" onClick={() => router.refresh()} className="btn-primary mx-auto mb-3">
                {t('products.retry')}
              </button>
              <div>
                <Link href="/contact" className="btn-secondary">{t('home.contactCTA.button')}</Link>
              </div>
            </div>
          )}

          {/* 搜索/筛选无结果 */}
          {showNoResults && (
            <div className="py-20 text-center">
              <MagnifyingGlass size={64} className="mx-auto mb-4 text-zinc-200" />
              <h3 className="mb-2 text-lg font-medium text-zinc-700">{t('products.noResultsTitle')}</h3>
              <p className="mb-6 text-zinc-600">{t('products.noResultsHint')}</p>
              <Link href="/products" className="btn-primary mx-auto mb-3">{t('products.clearFilters')}</Link>
            </div>
          )}

          {/* 无产品（未筛选） */}
          {showEmpty && (
            <div className="py-20 text-center">
              <Cube size={64} className="mx-auto mb-4 text-zinc-200" />
              <h3 className="mb-2 text-lg font-medium text-zinc-700">{t('products.emptyTitle')}</h3>
              <p className="mb-6 text-zinc-600">{t('products.emptyHint')}</p>
              <Link href="/contact" className="btn-secondary">{t('home.contactCTA.button')}</Link>
            </div>
          )}

          {products.length > 0 && (
            <div className={productCardGridClassName}>
              {products.map((product, i) => (
                <motion.div key={product.id} className="h-full" data-reveal {...fadeIn} transition={{ ...fadeIn.transition, delay: i * 0.06 }}>
                  <ProductCard product={product} lang={lang} onCustomize={handleCustomize} />
                </motion.div>
              ))}
            </div>
          )}

          {/* 分页：真实导航（Link）→ 服务端重新取数，浏览器前进/后退天然可用。
              组件内部只渲染 `totalPages > 1`，`page` 1 起；筛选状态由 `hrefFor` 带过去。 */}
          <Pagination
            page={page}
            totalPages={totalPages}
            namespace="products"
            hrefFor={(target) => hrefFor({ page: target })}
          />
        </div>
      </section>

      {/* CTA */}
      <CtaBand title={t('home.contactCTA.title')} subtitle={t('home.contactCTA.subtitle')}>
        <Link href="/contact" className="btn-on-ink">{t('home.contactCTA.button')}</Link>
      </CtaBand>
    </div>
  );
}
