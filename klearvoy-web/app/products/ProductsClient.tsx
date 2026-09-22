'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import type { ProductResponse } from '@/lib/api';
import {
  productDisplayName,
  productsFilterPath,
  seriesDisplayName,
  seriesKeyFromGroup,
  type ProductsFilter,
  type SeriesItem,
} from '@/lib/catalog';
import { DEFAULT_PRODUCT_SORT, PRODUCT_SORT_OPTIONS } from '@/lib/products-query';
import { formatCount } from '@/lib/format';
import ProductCard from '@/components/products/ProductCard';
import { ChevronEnd, ChevronStart, Cube, MagnifyingGlass, Warning, XMark } from '@/components/icons';

const fadeIn = { initial: { opacity: 0, y: 20 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-40px' }, transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] as const } };

/** 材质筛选项：`code` 是后端材质码（URL 用它），`name` 是显示名。 */
export interface MaterialOption {
  code: string;
  name: string;
}

interface ProductsClientProps {
  products: ProductResponse[];
  totalElements: number;
  totalPages: number;
  /** 当前页码（**1 起**，与 URL `?page=` 同口径；服务端已把后端 0 起 index 转成 1 起）。 */
  page: number;
  search: string;
  /** 已解析的当前系列 slug（解析不到时为 null）。 */
  activeSeries: string | null;
  /** 已采用的当前材质代码（字典里没有时为 null）。 */
  activeMaterial: string | null;
  /** 当前排序键（白名单内，见 PRODUCT_SORT_OPTIONS）。 */
  sort: string;
  /** 系列筛选选项（来自 `GET /api/series`，不再从产品数组里推）。 */
  seriesOptions: SeriesItem[];
  /** 材质筛选选项（来自 `GET /api/materials`，不再从产品数组里推）。 */
  materialOptions: MaterialOption[];
  fetchError?: string;
}

/**
 * 产品列表页（客户端视图）。
 *
 * **URL 是唯一状态源**：筛选 / 搜索 / 排序 / 页码全部从地址栏来（服务端组件解析后经 props 下发），
 * 交互走**真实导航**（`router.push`）改写 URL → 服务端重新取数。因此浏览器前进/后退天然可用，
 * 页面状态与 URL 不可能不一致。
 *
 * 为什么不再用 `window.history.pushState`（OP-63 的旧实现）：那样写 URL 但不触发服务端取数，
 * 于是筛选只能在**已经全量拉下来的产品数组**上做——产品数一旦超过一次拉取的上限（`size=500`）
 * 就静默漏数据。改成真实导航后，筛选/分页/搜索都下推到 DB，数量不再有上限。
 */
export default function ProductsClient({
  products,
  totalElements,
  totalPages,
  page,
  search,
  activeSeries,
  activeMaterial,
  sort,
  seriesOptions,
  materialOptions,
  fetchError,
}: ProductsClientProps) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const lang = i18n.language;

  // 系列/材质选项：键用于 URL（slug / 后端材质码），显示名按当前语言取（系列名已迁到翻译表）。
  const seriesChips = seriesOptions
    .map((option) => ({ key: seriesKeyFromGroup(option), label: seriesDisplayName(option, lang) }))
    .filter((chip) => chip.key !== '' && chip.label !== '');
  const materialChips = materialOptions.map((option) => ({
    key: option.code,
    label: option.name || option.code,
  }));

  /**
   * 把一次交互写进地址栏并触发服务端重新取数。
   *
   * 拼接一律交给 `lib/catalog.ts#productsFilterPath`（**唯一口径**：卡片上的材质链接、系列链接、
   * 分页链接都用它）。这里只决定"带上哪些当前状态"——除被改动的维度外全部保留，且**换筛选/排序/
   * 搜索时回到第 1 页**（`page: null`），否则会停在一个新结果集里不存在的页码上。
   */
  const go = (over: Partial<ProductsFilter>) => {
    router.push(
      productsFilterPath({
        series: activeSeries,
        material: activeMaterial,
        search,
        sort: sort === DEFAULT_PRODUCT_SORT ? null : sort,
        page: null,
        ...over,
      })
    );
  };

  const submitSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get('search');
    go({ search: typeof value === 'string' ? value.trim() : '' });
  };

  const handleCustomize = (product: ProductResponse) => {
    const name = productDisplayName(product, lang);
    // type=custom 显式声明预填类型：联系页此前靠嗅探预填文案里的"定制"/"Customize"判断，
    // 其余 9 种语言的访客一律命中不了（详见 app/contact/ContactClient.tsx 的注释）。
    router.push(`/contact?type=custom&subject=${encodeURIComponent(t('contact.subjects.custom'))}&message=${encodeURIComponent(t('products.customizeMessage', { name, code: product.companyCode }))}`);
  };

  const hasFilters = activeSeries !== null || activeMaterial !== null || search !== '';
  const showError = Boolean(fetchError) && products.length === 0;
  const showNoResults = !fetchError && products.length === 0 && hasFilters;
  const showEmpty = !fetchError && products.length === 0 && !hasFilters;

  const chipBase = 'inline-flex min-h-11 items-center rounded-2xl px-4 py-2.5 text-sm font-medium transition-colors';
  const chipOn = 'bg-zinc-900 text-white';
  // 非激活态从 bg-zinc-50/text-zinc-600 提到 zinc-100/zinc-700：灰底灰字在浅色下对比度不足。
  const chipOff = 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200';
  const activeMaterialLabel = materialChips.find((m) => m.key === activeMaterial)?.label ?? activeMaterial;
  const activeSeriesLabel = seriesChips.find((s) => s.key === activeSeries)?.label ?? activeSeries;

  return (
    <div className="min-h-dvh bg-white">
      {/* Hero — left aligned */}
      <section className="relative flex min-h-[50vh] items-center overflow-hidden bg-zinc-950">
        <div className="absolute inset-0">
          {/* 纯装饰：标题已在 <h1> 里，alt 留空避免读屏重复念一遍。 */}
          <Image src="/assets/images/products/engineering-solution-scene.png" alt="" fill className="object-cover opacity-50" preload sizes="100vw" quality={85} />
          <div className="absolute inset-0 bg-gradient-to-r from-zinc-950 via-zinc-950/60 to-zinc-950/20" />
        </div>
        <div className="relative z-10 mx-auto w-full max-w-7xl px-6 py-24 lg:px-8">
          <h1 className="text-4xl font-semibold tracking-tight text-white md:text-5xl">{t('products.title')}</h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-zinc-300 md:text-base">{t('products.metaDescription')}</p>
        </div>
      </section>

      {/* Filter / search / sort bar。
          top-20（80px）= 滚动后 Navbar 的实际高度（py-3 + h-14）；此前是 top-16（64px），
          筛选条会被压到固定导航栏下面。 */}
      <section className="sticky top-20 z-20 scroll-mt-24 border-b border-zinc-100 bg-white py-6">
        <div className="mx-auto max-w-7xl space-y-4 px-6 lg:px-8">
          {/* 搜索 + 排序。
              图标与 placeholder 取 zinc-500 而非 zinc-400：两者都压在 `bg-white` 的输入框上，
              zinc-400 落白底只有 2.56:1（低于 WCAG AA 文本 4.5:1）。v2.15 修 DownloadClient
              同类问题时漏了这一处，现由 lib/design.test.ts 的「浅底不用 zinc-400」守卫兜住。 */}
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <form role="search" onSubmit={submitSearch} className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
              <label htmlFor="products-search" className="text-xs font-medium uppercase tracking-[0.2em] text-zinc-500">
                {t('products.searchLabel')}
              </label>
              <div className="relative flex-1">
                <MagnifyingGlass size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                <input
                  key={search}
                  id="products-search"
                  name="search"
                  type="search"
                  defaultValue={search}
                  placeholder={t('products.searchPlaceholder')}
                  className="min-h-11 w-full rounded-2xl border border-zinc-200 bg-white ps-9 pe-3 text-sm text-zinc-900 placeholder:text-zinc-500"
                />
              </div>
              <button type="submit" className="btn-primary shrink-0">{t('products.searchSubmit')}</button>
            </form>

            <div className="flex items-center gap-2">
              <label htmlFor="products-sort" className="text-xs font-medium uppercase tracking-[0.2em] text-zinc-500">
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

          {/* 系列 chips（来自 GET /api/series）*/}
          {seriesChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('products.filterSeriesLabel')}>
              <Link
                href={productsFilterPath({ material: activeMaterial, search, sort: sort === DEFAULT_PRODUCT_SORT ? null : sort })}
                aria-current={activeSeries === null ? 'true' : undefined}
                className={`${chipBase} ${activeSeries === null ? chipOn : chipOff}`}>
                {t('products.allProducts')}
              </Link>
              {seriesChips.map((s) => (
                <Link
                  key={s.key}
                  href={productsFilterPath({ series: s.key, material: activeMaterial, search, sort: sort === DEFAULT_PRODUCT_SORT ? null : sort })}
                  aria-current={activeSeries === s.key ? 'true' : undefined}
                  className={`${chipBase} ${activeSeries === s.key ? chipOn : chipOff}`}>
                  {s.label}
                </Link>
              ))}
            </div>
          )}

          {/* 材质 chips（来自 GET /api/materials；值用后端材质码，不是显示名）*/}
          {materialChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('products.material')}>
              <span className="me-1 text-xs font-medium uppercase tracking-[0.2em] text-zinc-500">{t('products.material')}</span>
              <Link
                href={productsFilterPath({ series: activeSeries, search, sort: sort === DEFAULT_PRODUCT_SORT ? null : sort })}
                aria-current={activeMaterial === null ? 'true' : undefined}
                className={`${chipBase} ${activeMaterial === null ? chipOn : chipOff}`}>
                {t('products.allProducts')}
              </Link>
              {materialChips.map((m) => (
                <Link
                  key={m.key}
                  href={productsFilterPath({ series: activeSeries, material: m.key, search, sort: sort === DEFAULT_PRODUCT_SORT ? null : sort })}
                  aria-current={activeMaterial === m.key ? 'true' : undefined}
                  className={`${chipBase} ${activeMaterial === m.key ? chipOn : chipOff}`}>
                  {m.label}
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Products — 2-col zig-zag (taste-skill: NO 3-col) */}
      <section className="bg-white py-20">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className="mb-12">
            <p className="mb-3 text-xs font-medium uppercase tracking-[0.2em] text-zinc-500">{t('products.subtitle')}</p>
            <h2 className="text-3xl font-semibold tracking-tight text-zinc-900 md:text-4xl">{t('products.heading')}</h2>
          </div>

          {/* Count + 分项清除：明确"这一页几条 / 共几条"，并允许只撤掉其中一个条件。 */}
          {products.length > 0 && (
            <div className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-zinc-100 pt-6">
              <p aria-live="polite" className="text-sm tabular-nums text-zinc-600">
                {t('products.showing', {
                  shown: formatCount(products.length, lang),
                  total: formatCount(totalElements, lang),
                })}
              </p>
              {activeSeries && (
                <Link
                  href={productsFilterPath({ material: activeMaterial, search, sort: sort === DEFAULT_PRODUCT_SORT ? null : sort })}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl text-sm font-medium text-zinc-700 underline underline-offset-4 hover:text-zinc-900"
                  aria-label={t('products.clearSeries')}>
                  {activeSeriesLabel}
                  <XMark size={14} />
                </Link>
              )}
              {activeMaterial && (
                <Link
                  href={productsFilterPath({ series: activeSeries, search, sort: sort === DEFAULT_PRODUCT_SORT ? null : sort })}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl text-sm font-medium text-zinc-700 underline underline-offset-4 hover:text-zinc-900"
                  aria-label={t('products.clearMaterial')}>
                  {activeMaterialLabel}
                  <XMark size={14} />
                </Link>
              )}
              {search !== '' && (
                <Link
                  href={productsFilterPath({ series: activeSeries, material: activeMaterial, sort: sort === DEFAULT_PRODUCT_SORT ? null : sort })}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl text-sm font-medium text-zinc-700 underline underline-offset-4 hover:text-zinc-900"
                  aria-label={t('products.clearSearch')}>
                  {search}
                  <XMark size={14} />
                </Link>
              )}
              {hasFilters && (
                <Link
                  href="/products"
                  className="inline-flex min-h-11 items-center rounded-2xl text-sm font-medium text-zinc-500 underline underline-offset-4 hover:text-zinc-900">
                  {t('products.clearFilters')}
                </Link>
              )}
            </div>
          )}

          {/* Error */}
          {showError && (
            <div className="py-20 text-center">
              <Warning size={64} className="mx-auto mb-4 text-zinc-200" />
              <h3 className="mb-2 text-lg font-medium text-zinc-700">{t('products.loadError')}</h3>
              <p className="mb-6 text-zinc-600">{t('products.loadErrorHint')}</p>
              <Link href="/contact" className="btn-primary">{t('home.contactCTA.button')}</Link>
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

          {/* Grid — 2 columns, zig-zag style。
              栅格断点从 md 提到 lg：md（768px）下每张卡只有约 330px，
              而卡片自身是"图 208px + 文字"的横排，会被挤成一团。 */}
          {products.length > 0 && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {products.map((product, i) => (
                <motion.div key={product.id} data-reveal {...fadeIn} transition={{ ...fadeIn.transition, delay: i * 0.06 }}>
                  <ProductCard product={product} lang={lang} onCustomize={handleCustomize} />
                </motion.div>
              ))}
            </div>
          )}

          {/* 分页：真实导航（Link）→ 服务端重新取数，浏览器前进/后退天然可用。
              页码 1 起：第 1 页无"上一页"，末页无"下一页"；链接直接带目标页码（`page - 1` / `page + 1`）。 */}
          {totalPages > 1 && (
            <nav aria-label={t('products.paginationLabel')} className="mt-12 flex items-center justify-center gap-4 border-t border-zinc-100 pt-8">
              {page > 1 ? (
                <Link
                  href={productsFilterPath({ series: activeSeries, material: activeMaterial, search, sort: sort === DEFAULT_PRODUCT_SORT ? null : sort, page: page - 1 })}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl bg-zinc-100 px-4 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-200">
                  <ChevronStart size={16} />
                  {t('products.prevPage')}
                </Link>
              ) : (
                <span aria-hidden="true" className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl bg-zinc-50 px-4 py-2.5 text-sm font-medium text-zinc-300">
                  <ChevronStart size={16} />
                  {t('products.prevPage')}
                </span>
              )}
              <p aria-live="polite" className="text-sm tabular-nums text-zinc-600">
                {t('products.pageStatus', { page, total: totalPages })}
              </p>
              {page < totalPages ? (
                <Link
                  href={productsFilterPath({ series: activeSeries, material: activeMaterial, search, sort: sort === DEFAULT_PRODUCT_SORT ? null : sort, page: page + 1 })}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl bg-zinc-100 px-4 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-200">
                  {t('products.nextPage')}
                  <ChevronEnd size={16} />
                </Link>
              ) : (
                <span aria-hidden="true" className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl bg-zinc-50 px-4 py-2.5 text-sm font-medium text-zinc-300">
                  {t('products.nextPage')}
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
          <h2 className="mb-4 text-3xl font-semibold tracking-tight text-zinc-900">{t('home.contactCTA.title')}</h2>
          <p className="mb-8 text-zinc-600">{t('home.contactCTA.subtitle')}</p>
          <Link href="/contact" className="btn-primary">{t('home.contactCTA.button')}</Link>
        </div>
      </section>
    </div>
  );
}
