'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import type { ProductResponse } from '@/lib/api';
import { collectMaterials } from '@/lib/catalog';

const fadeIn = { initial: { opacity: 0, y: 20 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-40px' }, transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] as const } };

interface ProductsClientProps {
  products: ProductResponse[];
  fetchError?: string;
  /** 来自 ?series=<系列名>：必须命中真实数据才生效，脏 URL 不会导致空列表。 */
  initialSeries?: string | null;
  /** 来自 ?category=<材质代码>：语义与后端 /api/products?category= 一致（材质筛选）。 */
  initialMaterial?: string | null;
}

export default function ProductsClient({
  products: initialProducts,
  fetchError: initialError,
  initialSeries = null,
  initialMaterial = null,
}: ProductsClientProps) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const isZh = i18n.language === 'zh';
  // 初值必须命中真实数据才采用：否则一个过期/手写的 URL 会让页面显示空列表。
  const [activeSeries, setActiveSeries] = useState<string | null>(
    initialSeries && initialProducts.some((p) => p.seriesName === initialSeries) ? initialSeries : null
  );
  const [activeMaterial, setActiveMaterial] = useState<string | null>(
    initialMaterial && initialProducts.some((p) => p.material === initialMaterial) ? initialMaterial : null
  );

  const seriesNames = Array.from(new Set(initialProducts.map(p => p.seriesName).filter(Boolean))).sort();
  const materials = collectMaterials(initialProducts);
  const filteredProducts = initialProducts.filter(
    (p) => (!activeSeries || p.seriesName === activeSeries) && (!activeMaterial || p.material === activeMaterial)
  );

  /**
   * 把筛选状态同步到地址栏（可分享、可刷新）。
   * 用原生 history.replaceState 而不是 router.replace：后者会让 server component 重新渲染，
   * 于是每点一次筛选就重跑一次 products/page.tsx 里 cache:'no-store' 的全量拉取。
   * Next.js 会把原生 replaceState 接入自身路由（见 node_modules/next/dist/docs/01-app/01-getting-started/04-linking-and-navigating.md）。
   */
  const syncUrl = (series: string | null, material: string | null) => {
    const params = new URLSearchParams();
    if (series) params.set('series', series);
    if (material) params.set('category', material);
    const qs = params.toString();
    window.history.replaceState(null, '', qs ? `/products?${qs}` : '/products');
  };

  const selectSeries = (value: string | null) => {
    setActiveSeries(value);
    syncUrl(value, activeMaterial);
  };

  const selectMaterial = (value: string | null) => {
    setActiveMaterial(value);
    syncUrl(activeSeries, value);
  };

  const clearFilters = () => {
    setActiveSeries(null);
    setActiveMaterial(null);
    window.history.replaceState(null, '', '/products');
  };

  const handleCustomize = (e: React.MouseEvent, product: ProductResponse) => {
    e.preventDefault(); e.stopPropagation();
    const name = isZh ? product.nameCn : product.nameEn;
    router.push(`/contact?subject=${encodeURIComponent(`${t('products.customize')} - ${name}`)}&message=${encodeURIComponent(t('products.customizeMessage', { name, code: product.companyCode }))}`);
  };

  const getName = (p: ProductResponse) => isZh ? p.nameCn : p.nameEn;
  const getDesc = (p: ProductResponse) => { const parts: string[] = []; if (p.materialName || p.material) parts.push(p.materialName || p.material); if (p.subtype) parts.push(p.subtype); if (p.remark) parts.push(p.remark); return parts.length > 0 ? parts.join(' · ') : t('products.defaultDescription'); };

  return (
    <div className="min-h-screen bg-white">
      {/* Hero — left aligned */}
      <section className="relative min-h-[50vh] flex items-center bg-zinc-950 overflow-hidden">
        <div className="absolute inset-0">
          <Image src="/assets/images/products/engineering-solution-scene.png" alt={t('products.title')} fill className="object-cover opacity-50" preload sizes="100vw" quality={85} />
          <div className="absolute inset-0 bg-gradient-to-r from-zinc-950 via-zinc-950/60 to-zinc-950/20" />
        </div>
        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 w-full py-24">
          <h1 className="text-4xl md:text-5xl font-semibold text-white tracking-tight">{t('products.title')}</h1>
        </div>
      </section>

      {/* Filter — left aligned */}
      {(seriesNames.length > 0 || materials.length > 1) && (
        <section className="py-8 bg-white sticky top-16 z-20 border-b border-zinc-100">
          <div className="max-w-7xl mx-auto px-6 lg:px-8 space-y-4">
            {seriesNames.length > 0 && (
              <div className="flex flex-wrap gap-2">
                <button onClick={() => selectSeries(null)}
                  className={`px-5 py-2.5 text-sm font-medium rounded-xl transition-all cursor-pointer ${activeSeries === null ? 'bg-zinc-900 text-white' : 'bg-zinc-50 text-zinc-600 hover:bg-zinc-100'}`}>
                  {t('products.allProducts')}
                </button>
                {seriesNames.map(s => (
                  <button key={s} onClick={() => selectSeries(s)}
                    className={`px-5 py-2.5 text-sm font-medium rounded-xl transition-all cursor-pointer ${activeSeries === s ? 'bg-zinc-900 text-white' : 'bg-zinc-50 text-zinc-600 hover:bg-zinc-100'}`}>
                    {s}
                  </button>
                ))}
              </div>
            )}

            {materials.length > 1 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium uppercase tracking-[0.2em] text-zinc-500 mr-1">{t('products.material')}</span>
                <button onClick={() => selectMaterial(null)}
                  className={`px-4 py-2 text-sm font-medium rounded-xl transition-all cursor-pointer ${activeMaterial === null ? 'bg-zinc-900 text-white' : 'bg-zinc-50 text-zinc-600 hover:bg-zinc-100'}`}>
                  {t('products.allProducts')}
                </button>
                {materials.map(m => (
                  <button key={m.code} onClick={() => selectMaterial(m.code)}
                    className={`px-4 py-2 text-sm font-medium rounded-xl transition-all cursor-pointer ${activeMaterial === m.code ? 'bg-zinc-900 text-white' : 'bg-zinc-50 text-zinc-600 hover:bg-zinc-100'}`}>
                    {m.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Products — 2-col zig-zag (taste-skill: NO 3-col) */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="mb-12">
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-zinc-400 mb-3">{t('products.subtitle')}</p>
            <h2 className="text-3xl md:text-4xl font-semibold tracking-tight text-zinc-900">{t('products.heading')}</h2>
          </div>

          {/* Error */}
          {initialError && initialProducts.length === 0 && (
            <div className="text-center py-20">
              <svg className="w-16 h-16 text-zinc-200 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" /></svg>
              <h3 className="text-lg font-medium text-zinc-700 mb-2">{t('products.loadError')}</h3>
              <p className="text-zinc-500 mb-6">{t('products.loadErrorHint')}</p>
              <Link href="/contact" className="inline-block bg-zinc-900 text-white px-8 py-3 text-sm font-medium rounded-2xl hover:bg-zinc-800 transition-colors">{t('home.contactCTA.button')}</Link>
            </div>
          )}

          {/* Empty */}
          {!initialError && filteredProducts.length === 0 && (
            <div className="text-center py-20">
              <svg className="w-16 h-16 text-zinc-200 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>
              <h3 className="text-lg font-medium text-zinc-700 mb-2">{t('products.emptyTitle')}</h3>
              <p className="text-zinc-500 mb-6">{t('products.emptyHint')}</p>
              {(activeSeries || activeMaterial) && (
                <button onClick={clearFilters}
                  className="mb-3 block mx-auto bg-zinc-900 text-white px-8 py-3 text-sm font-medium rounded-2xl hover:bg-zinc-800 transition-colors cursor-pointer">
                  {t('products.allProducts')}
                </button>
              )}
              <Link href="/contact" className="inline-block bg-zinc-900 text-white px-8 py-3 text-sm font-medium rounded-2xl hover:bg-zinc-800 transition-colors">{t('home.contactCTA.button')}</Link>
            </div>
          )}

          {/* Grid — 2 columns, zig-zag style */}
          {filteredProducts.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {filteredProducts.map((product, i) => {
                const cardImages = product.images && product.images.length > 0 ? product.images : (product.imagePath ? [product.imagePath] : []);
                return (
                  <motion.div key={product.id} data-reveal {...fadeIn} transition={{ ...fadeIn.transition, delay: i * 0.06 }}>
                    <Link href={`/products/${product.id}`}
                      className="group flex flex-col sm:flex-row gap-5 bg-white rounded-2xl border border-zinc-100 p-4 hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.08)] transition-all duration-300">
                      <div className="sm:w-52 h-52 shrink-0 rounded-xl overflow-hidden bg-zinc-50 relative">
                        {cardImages.length > 0 ? (
                          <>
                            <Image src={cardImages[0]} alt={getName(product)} fill className="object-cover group-hover:scale-105 transition-transform duration-500" sizes="200px" quality={85} loading="lazy" unoptimized={cardImages[0].startsWith('http')} />
                            {cardImages.length > 1 && <span className="absolute bottom-2 right-2 bg-black/60 text-white text-xs px-2 py-0.5 rounded-full">+{cardImages.length - 1}</span>}
                          </>
                        ) : (
                          <div className="w-full h-full flex items-center justify-center"><svg className="w-10 h-10 text-zinc-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg></div>
                        )}
                      </div>
                      <div className="flex flex-col justify-center flex-1 min-w-0 py-1">
                        <h3 className="text-lg font-semibold text-zinc-900 mb-2 line-clamp-2">{getName(product)}</h3>
                        <div className="flex items-center gap-2 mb-2">
                          {product.seriesName && <span className="text-xs font-medium text-zinc-500 bg-zinc-50 px-2 py-0.5 rounded">{product.seriesName}</span>}
                          {(product.materialName || product.material) && <span className="text-xs text-zinc-400">{product.materialName || product.material}</span>}
                        </div>
                        <p className="text-sm text-zinc-500 leading-relaxed line-clamp-2 mb-4">{getDesc(product)}</p>
                        <div className="flex items-center gap-2">
                          <span className="flex-1 text-center text-sm font-medium text-zinc-600 py-2 border border-zinc-200 rounded-xl group-hover:bg-zinc-900 group-hover:text-white group-hover:border-zinc-900 transition-all">{t('products.viewDetails')}</span>
                          <button onClick={e => handleCustomize(e, product)} className="px-4 py-2 text-sm font-medium bg-zinc-900 text-white rounded-xl hover:bg-zinc-800 transition-colors cursor-pointer">{t('products.customize')}</button>
                        </div>
                      </div>
                    </Link>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* CTA */}
      <section className="py-24 bg-zinc-50">
        <div className="max-w-2xl mx-auto px-6 lg:px-8 text-center">
          <h2 className="text-3xl font-semibold tracking-tight text-zinc-900 mb-4">{t('home.contactCTA.title')}</h2>
          <p className="text-zinc-500 mb-8">{t('home.contactCTA.subtitle')}</p>
          <Link href="/contact" className="inline-block bg-zinc-900 text-white px-10 py-4 text-sm font-semibold rounded-2xl hover:bg-zinc-800 transition-all active:scale-[0.98]">{t('home.contactCTA.button')}</Link>
        </div>
      </section>
    </div>
  );
}
