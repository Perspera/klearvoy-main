'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import type { ProductResponse } from '@/lib/api';
import { collectMaterials, productDisplayName, seriesKeyFromProduct, seriesLabelFromProduct } from '@/lib/catalog';
import { formatCount } from '@/lib/format';
import ProductCard from '@/components/products/ProductCard';

const fadeIn = { initial: { opacity: 0, y: 20 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-40px' }, transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] as const } };

interface ProductsClientProps {
  products: ProductResponse[];
  fetchError?: string;
  /** 来自 ?series=<slug>（兼容旧的中文系列名）：必须命中真实数据才生效，脏 URL 不会导致空列表。 */
  initialSeries?: string | null;
  /** 来自 ?category=<材质代码>：语义与后端 /api/products?category= 一致（材质筛选）。 */
  initialMaterial?: string | null;
  /**
   * 后端返回的总数。列表固定按 `size=500` 拉取，超过就会**静默截断** ——
   * 渲染时用它和已加载条数比较，把静默失败变成可见提示。
   */
  totalElements?: number | null;
}

export default function ProductsClient({
  products,
  fetchError,
  initialSeries = null,
  initialMaterial = null,
  totalElements = null,
}: ProductsClientProps) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const lang = i18n.language;

  /**
   * 筛选状态的唯一来源是地址栏。
   *
   * 修复的问题：此前状态放在 useState 里，只用 window.history.replaceState 写 URL，
   * 于是浏览器前进/后退不会恢复筛选（离开 /products?series=X 再回来筛选就丢了），
   * 而且 selectSeries 直接读另一个 state（activeMaterial）——同一批次里连点两个筛选时
   * 写进 URL 的可能是上一个值（stale closure）。
   *
   * 现在：点击 → pushState 写 URL → useSearchParams() 变化 → 重新渲染并重算筛选结果。
   * 浏览器后退天然可用，也不再有两个状态源需要互相同步。
   *
   * 仍然不用 router.replace/push：那会让服务端组件重跑 products/page.tsx 里
   * cache:'no-store' 的全量拉取，每点一次筛选打一次后端。原生 history API 会被
   * Next.js 路由接管（见 node_modules/next/dist/docs/.../04-linking-and-navigating.md:341-395），
   * 但不会触发本次导航的服务端重新渲染。
   */
  const searchParams = useSearchParams();
  const urlSeries = searchParams.get('series') ?? initialSeries;
  const urlMaterial = searchParams.get('category') ?? initialMaterial;

  const seriesOptions = (() => {
    // key 用 slug（各语言一致），没有 slug 的旧数据回退中文名；label 按当前语言取。
    // 排序按键而不是按 label：label 在服务端与浏览器上可能因 locale 不同而顺序不一致，
    // 那会造成 hydration 不匹配。
    const map = new Map<string, string>();
    for (const p of products) {
      const key = seriesKeyFromProduct(p);
      if (!key) continue;
      if (!map.has(key)) map.set(key, seriesLabelFromProduct(p, lang));
    }
    return Array.from(map, ([key, label]) => ({ key, label })).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  })();
  const materials = collectMaterials(products);

  // 初值必须命中真实数据才采用：否则一个过期/手写的 URL 会让页面显示空列表。
  // 兼容两种键：新的 slug 与旧的中文系列名（老链接、收藏、外链都在用中文名）。
  const matchesSeries = (p: ProductResponse, value: string) =>
    seriesKeyFromProduct(p) === value || (p.seriesName ?? '').trim() === value;

  const activeSeries = urlSeries && products.some((p) => matchesSeries(p, urlSeries)) ? urlSeries : null;
  const activeMaterial =
    urlMaterial && products.some((p) => p.material === urlMaterial) ? urlMaterial : null;

  const filteredProducts = products.filter(
    (p) => (!activeSeries || matchesSeries(p, activeSeries)) && (!activeMaterial || p.material === activeMaterial)
  );

  /** 把筛选组合写进地址栏（先删后加，避免留下空参数）。 */
  const syncUrl = useCallback((series: string | null, material: string | null) => {
    const params = new URLSearchParams();
    if (series) params.set('series', series);
    if (material) params.set('category', material);
    const qs = params.toString();
    window.history.pushState(null, '', qs ? `/products?${qs}` : '/products');
  }, []);

  const selectSeries = (value: string | null) => syncUrl(value, activeMaterial);
  const selectMaterial = (value: string | null) => syncUrl(activeSeries, value);
  const clearFilters = () => syncUrl(null, null);

  const handleCustomize = (product: ProductResponse) => {
    const name = productDisplayName(product, lang);
    // type=custom 显式声明预填类型：联系页此前靠嗅探预填文案里的"定制"/"Customize"判断，
    // 其余 9 种语言的访客一律命中不了（详见 app/contact/ContactClient.tsx 的注释）。
    router.push(`/contact?type=custom&subject=${encodeURIComponent(t('contact.subjects.custom'))}&message=${encodeURIComponent(t('products.customizeMessage', { name, code: product.companyCode }))}`);
  };

  const hasFilters = activeSeries !== null || activeMaterial !== null;
  /** 列表被 size=500 截断时的真实总数；没截断时为 null（不渲染提示）。 */
  const truncatedTo =
    typeof totalElements === 'number' && Number.isFinite(totalElements) && totalElements > products.length
      ? totalElements
      : null;
  const chipBase = 'min-h-11 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer';
  const chipOn = 'bg-zinc-900 text-white';
  // 非激活态从 bg-zinc-50/text-zinc-600 提到 zinc-100/zinc-700：灰底灰字在浅色下对比度不足。
  const chipOff = 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200';

  return (
    <div className="min-h-screen bg-white">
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

      {/* Filter — left aligned。
          top-20（80px）= 滚动后 Navbar 的实际高度（py-3 + h-14）；
          此前是 top-16（64px），筛选条会被压到固定导航栏下面。 */}
      {(seriesOptions.length > 0 || materials.length > 1) && (
        <section className="sticky top-20 z-20 scroll-mt-24 border-b border-zinc-100 bg-white py-6">
          <div className="mx-auto max-w-7xl space-y-4 px-6 lg:px-8">
            {seriesOptions.length > 0 && (
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('products.filterSeriesLabel')}>
                <button
                  type="button"
                  onClick={() => selectSeries(null)}
                  aria-pressed={activeSeries === null}
                  className={`${chipBase} ${activeSeries === null ? chipOn : chipOff}`}>
                  {t('products.allProducts')}
                </button>
                {seriesOptions.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => selectSeries(s.key)}
                    aria-pressed={activeSeries === s.key}
                    className={`${chipBase} ${activeSeries === s.key ? chipOn : chipOff}`}>
                    {s.label}
                  </button>
                ))}
              </div>
            )}

            {materials.length > 1 && (
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('products.material')}>
                <span className="me-1 text-xs font-medium uppercase tracking-[0.2em] text-zinc-500">{t('products.material')}</span>
                <button
                  type="button"
                  onClick={() => selectMaterial(null)}
                  aria-pressed={activeMaterial === null}
                  className={`${chipBase} ${activeMaterial === null ? chipOn : chipOff}`}>
                  {t('products.allProducts')}
                </button>
                {materials.map((m) => (
                  <button
                    key={m.code}
                    type="button"
                    onClick={() => selectMaterial(m.code)}
                    aria-pressed={activeMaterial === m.code}
                    className={`${chipBase} ${activeMaterial === m.code ? chipOn : chipOff}`}>
                    {m.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Products — 2-col zig-zag (taste-skill: NO 3-col) */}
      <section className="bg-white py-20">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className="mb-12">
            <p className="mb-3 text-xs font-medium uppercase tracking-[0.2em] text-zinc-500">{t('products.subtitle')}</p>
            <h2 className="text-3xl font-semibold tracking-tight text-zinc-900 md:text-4xl">{t('products.heading')}</h2>
          </div>

          {/* 静默截断提示：列表固定按 size=500 拉取，超过后端会只返回前 500 条。
              此前没有任何提示（属"静默失败"），这里用后端返回的 totalElements 把它变可见。 */}
          {truncatedTo !== null && (
            <div
              role="status"
              className="mb-8 rounded-2xl border border-amber-100 bg-amber-50 px-5 py-4 text-sm text-amber-900">
              {t('products.truncated', {
                shown: formatCount(products.length, lang),
                total: formatCount(truncatedTo, lang),
              })}
            </div>
          )}

          {/* Count + 分项清除：筛选后明确"还剩几条"，并允许只撤掉其中一个条件
              （此前空结果时只能整体重置，用户想放松条件就得从头点）。 */}
          {products.length > 0 && (
            <div className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-zinc-100 pt-6">
              <p aria-live="polite" className="text-sm tabular-nums text-zinc-600">
                {t('products.showing', {
                  shown: formatCount(filteredProducts.length, lang),
                  total: formatCount(products.length, lang),
                })}
              </p>
              {activeSeries && (
                <button
                  type="button"
                  onClick={() => selectSeries(null)}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl text-sm font-medium text-zinc-700 underline underline-offset-4 hover:text-zinc-900"
                  aria-label={t('products.clearSeries')}>
                  {activeSeries}
                  <svg aria-hidden="true" className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              )}
              {activeMaterial && (
                <button
                  type="button"
                  onClick={() => selectMaterial(null)}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl text-sm font-medium text-zinc-700 underline underline-offset-4 hover:text-zinc-900"
                  aria-label={t('products.clearMaterial')}>
                  {materials.find((m) => m.code === activeMaterial)?.label ?? activeMaterial}
                  <svg aria-hidden="true" className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              )}
              {hasFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex min-h-11 cursor-pointer items-center rounded-xl text-sm font-medium text-zinc-500 underline underline-offset-4 hover:text-zinc-900">
                  {t('products.clearFilters')}
                </button>
              )}
            </div>
          )}

          {/* Error */}
          {fetchError && products.length === 0 && (
            <div className="py-20 text-center">
              <svg aria-hidden="true" className="mx-auto mb-4 h-16 w-16 text-zinc-200" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" /></svg>
              <h3 className="mb-2 text-lg font-medium text-zinc-700">{t('products.loadError')}</h3>
              <p className="mb-6 text-zinc-600">{t('products.loadErrorHint')}</p>
              <Link href="/contact" className="inline-flex min-h-11 items-center rounded-2xl bg-zinc-900 px-8 py-3 text-sm font-medium text-white transition-colors hover:bg-zinc-800">{t('home.contactCTA.button')}</Link>
            </div>
          )}

          {/* Empty */}
          {!fetchError && filteredProducts.length === 0 && (
            <div className="py-20 text-center">
              <svg aria-hidden="true" className="mx-auto mb-4 h-16 w-16 text-zinc-200" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>
              <h3 className="mb-2 text-lg font-medium text-zinc-700">{t('products.emptyTitle')}</h3>
              <p className="mb-6 text-zinc-600">{t('products.emptyHint')}</p>
              {hasFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mx-auto mb-3 inline-flex min-h-11 cursor-pointer items-center rounded-2xl bg-zinc-900 px-8 py-3 text-sm font-medium text-white transition-colors hover:bg-zinc-800">
                  {t('products.clearFilters')}
                </button>
              )}
              <Link href="/contact" className="inline-flex min-h-11 items-center rounded-2xl border border-zinc-200 px-8 py-3 text-sm font-medium text-zinc-900 transition-colors hover:bg-zinc-50">{t('home.contactCTA.button')}</Link>
            </div>
          )}

          {/* Grid — 2 columns, zig-zag style。
              栅格断点从 md 提到 lg：md（768px）下每张卡只有约 330px，
              而卡片自身是"图 208px + 文字"的横排，会被挤成一团。 */}
          {filteredProducts.length > 0 && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {filteredProducts.map((product, i) => (
                <motion.div key={product.id} data-reveal {...fadeIn} transition={{ ...fadeIn.transition, delay: i * 0.06 }}>
                  <ProductCard product={product} lang={lang} onCustomize={handleCustomize} />
                </motion.div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* CTA */}
      <section className="bg-zinc-50 py-24">
        <div className="mx-auto max-w-2xl px-6 text-center lg:px-8">
          <h2 className="mb-4 text-3xl font-semibold tracking-tight text-zinc-900">{t('home.contactCTA.title')}</h2>
          <p className="mb-8 text-zinc-600">{t('home.contactCTA.subtitle')}</p>
          <Link href="/contact" className="inline-flex min-h-11 items-center rounded-2xl bg-zinc-900 px-10 py-4 text-sm font-semibold text-white transition-all hover:bg-zinc-800 active:scale-[0.98]">{t('home.contactCTA.button')}</Link>
        </div>
      </section>
    </div>
  );
}
