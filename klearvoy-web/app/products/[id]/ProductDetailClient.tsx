'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import type { ProductResponse } from '@/lib/api';
import { productDisplayName, productImages, productSpecs, seriesKeyFromProduct, seriesLabelFromProduct } from '@/lib/catalog';
import { formatCount } from '@/lib/format';
import ProductCard from '@/components/products/ProductCard';

/**
 * 产品详情页（客户端壳）。
 *
 * 本轮修掉的缺陷：
 * - 取名无回退：此前 `isZh ? nameCn : nameEn` 任一侧为空就把字面量 undefined 渲染进 <h1>，
 *   而服务端 metadata/JSON-LD 用的是带回退的写法——同页两套逻辑。现在统一走
 *   productDisplayName()，可见标题与 <title>、面包屑、结构化数据必然同名。
 * - 主图缺 sizes：<Image fill preload> 默认 100vw，而实际渲染盒在桌面端是 5 栏栅格里的
 *   3 栏（约 704px），白白取 1200–1920px 的变体。
 * - 图库交互：主图上的 onClick 切图（非语义、键盘不可用）已去掉；左右按钮补了可访问名、
 *   命中区提到 44px；缩略图 alt 不再是硬编码中文"缩略图 N"。
 * - 参数表：此前是"有则渲染"的散点写法，项数随数据变化、顺序不定，且 Spec 的 highlight
 *   参数从来没有调用方传入。现在由 productSpecs() 产出固定顺序，缺值不渲染空槽。
 */
export default function ProductDetailClient({ product, relatedProducts }: { product: ProductResponse; relatedProducts: ProductResponse[] }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const lang = i18n.language;
  const [activeImage, setActiveImage] = React.useState(0);
  const [zoomed, setZoomed] = React.useState(false);

  const productName = productDisplayName(product, lang);
  const allImages = productImages(product);
  const specs = productSpecs(product, t);
  const hasImages = allImages.length > 0;
  // activeImage 在图片列表变短时可能越界（客户端二次导航不会重置 state）。
  const safeIndex = activeImage < allImages.length ? activeImage : 0;
  const currentImage = hasImages ? allImages[safeIndex] : '';
  const showPager = allImages.length > 1;

  const goTo = (index: number) => {
    setActiveImage(index);
    setZoomed(false);
  };
  const goPrev = () => goTo(safeIndex === 0 ? allImages.length - 1 : safeIndex - 1);
  const goNext = () => goTo((safeIndex + 1) % allImages.length);

  const handleCustomize = () => {
    // type=custom 显式声明预填类型（同 ProductsClient：靠嗅探文案的旧做法只在中文/英文下生效）。
    router.push(`/contact?type=custom&subject=${encodeURIComponent(t('contact.subjects.custom'))}&message=${encodeURIComponent(t('productDetail.customizeMessage', { name: productName, code: product.companyCode }))}`);
  };

  const secondaryButton = 'inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl border border-zinc-200 px-6 py-3.5 text-sm font-semibold text-zinc-900 transition-colors hover:bg-zinc-50 cursor-pointer';

  return (
    <div className="min-h-screen bg-white">
      <section className="bg-white">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          {/* Breadcrumb — 与 page.tsx 输出的 BreadcrumbList JSON-LD 一一对应 */}
          <nav aria-label="Breadcrumb" className="py-6 text-sm text-zinc-600">
            <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <li>
                <Link href="/" className="transition-colors hover:text-zinc-900">{t('productDetail.home')}</Link>
              </li>
              <li aria-hidden="true" className="text-zinc-400">/</li>
              <li>
                <Link href="/products" className="transition-colors hover:text-zinc-900">{t('nav.products')}</Link>
              </li>
              <li aria-hidden="true" className="text-zinc-400">/</li>
              <li aria-current="page" className="text-zinc-900">{productName}</li>
            </ol>
          </nav>

          <div className="grid grid-cols-1 gap-12 pb-16 lg:grid-cols-5">
            {/* Gallery — 3/5 on desktop */}
            <div className="lg:sticky lg:top-24 lg:col-span-3 lg:self-start">
              <div
                role="group"
                aria-label={t('productDetail.gallery')}
                className="relative mb-4 aspect-square overflow-hidden rounded-2xl bg-zinc-50">
                {hasImages ? (
                  <>
                    <Image
                      src={currentImage}
                      alt={t('productDetail.imageN', { name: productName, index: safeIndex + 1 })}
                      fill
                      /* 实际渲染盒：lg 以上是 5 栏栅格里的 3 栏（约 704px），以下满宽。 */
                      sizes="(min-width: 1024px) 704px, 100vw"
                      className={zoomed ? 'object-contain p-4' : 'object-contain p-8'}
                      preload
                      unoptimized={currentImage.startsWith('http')}
                    />

                    {/* 缩放开关：代替此前"点主图切下一张"的非语义交互。 */}
                    <button
                      type="button"
                      onClick={() => setZoomed((v) => !v)}
                      aria-pressed={zoomed}
                      className="absolute right-3 top-3 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white/90 text-zinc-700 shadow-sm transition-colors hover:bg-white hover:text-zinc-900"
                      aria-label={zoomed ? t('productDetail.zoomOut') : t('productDetail.zoomIn')}
                      title={zoomed ? t('productDetail.zoomOut') : t('productDetail.zoomIn')}
                    >
                      <svg aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        {zoomed ? (
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0zM8 11h6" />
                        ) : (
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0zM11 8v6M8 11h6" />
                        )}
                      </svg>
                    </button>

                    {showPager && (
                      <>
                        <button
                          type="button"
                          onClick={goPrev}
                          aria-label={t('productDetail.prevImage')}
                          className="absolute left-3 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/90 text-zinc-700 shadow-lg transition-colors hover:bg-white hover:text-zinc-900">
                          <svg aria-hidden="true" className="h-5 w-5 rtl:rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
                        </button>
                        <button
                          type="button"
                          onClick={goNext}
                          aria-label={t('productDetail.nextImage')}
                          className="absolute right-3 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/90 text-zinc-700 shadow-lg transition-colors hover:bg-white hover:text-zinc-900">
                          <svg aria-hidden="true" className="h-5 w-5 rtl:rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                        </button>
                        {/* 切图时读屏可听到当前进度；视觉上仍是一个安静的小角标。 */}
                        <span
                          aria-live="polite"
                          className="absolute bottom-4 right-4 rounded-full bg-black/60 px-2.5 py-1 text-xs tabular-nums text-white">
                          {formatCount(safeIndex + 1, lang)} / {formatCount(allImages.length, lang)}
                        </span>
                      </>
                    )}
                  </>
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <svg aria-hidden="true" className="h-20 w-20 text-zinc-200" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                  </div>
                )}
              </div>

              {showPager && (
                <ul className="flex gap-2 overflow-x-auto pb-2">
                  {allImages.map((url, i) => (
                    <li key={`${url}-${i}`} className="shrink-0">
                      <button
                        type="button"
                        onClick={() => goTo(i)}
                        aria-current={i === safeIndex ? 'true' : undefined}
                        aria-label={t('productDetail.imageN', { name: productName, index: i + 1 })}
                        className={`relative block h-16 w-16 cursor-pointer overflow-hidden rounded-xl transition-all ${i === safeIndex ? 'ring-2 ring-zinc-900 ring-offset-2' : 'opacity-60 hover:opacity-100'}`}>
                        <Image src={url} alt="" fill className="object-cover" sizes="64px" unoptimized={url.startsWith('http')} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Info — 2/5 on desktop */}
            <div className="flex flex-col lg:col-span-2">
              {product.seriesName && (
                <Link
                  // URL 用系列的 slug（各语言一致）；旧数据没有 slug 时回退中文名
                  href={`/products?series=${encodeURIComponent(seriesKeyFromProduct(product))}`}
                  className="mb-4 inline-flex min-h-11 w-fit items-center rounded-lg bg-zinc-100 px-3 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-200">
                  {seriesLabelFromProduct(product, lang)}
                </Link>
              )}
              <h1 className="mb-2 text-2xl font-semibold tracking-tight text-zinc-900 md:text-3xl">{productName}</h1>
              <p className="mb-8 text-sm text-zinc-600">{t('productDetail.code')}: <span className="tabular-nums text-zinc-900">{product.companyCode}</span></p>

              {/* Specs */}
              {specs.length > 0 && (
                <div className="mb-8">
                  <h2 className="mb-3 text-xs font-medium uppercase tracking-[0.2em] text-zinc-500">{t('productDetail.specsTitle')}</h2>
                  <dl className="grid grid-cols-2 gap-3">
                    {specs.map((spec) => (
                      <div key={spec.key} className="rounded-xl bg-zinc-50 p-4">
                        <dt className="mb-1 text-xs text-zinc-600">{spec.label}</dt>
                        <dd className="text-sm font-semibold tabular-nums text-zinc-800">{spec.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}

              {/* Customization banner */}
              <div className="mb-8 rounded-2xl border border-amber-200 bg-amber-50 p-5">
                <div className="flex items-start gap-3">
                  <svg aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 3.055A9.001 9.001 0 1020.945 13H11V3.055z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.488 9H15V3.512A9.025 9.025 0 0120.488 9z" /></svg>
                  <div>
                    <p className="mb-1 text-sm font-semibold text-zinc-900">{t('productDetail.customizationAvailable')}</p>
                    <p className="text-xs leading-relaxed text-zinc-700">{t('productDetail.customizationDescription')}</p>
                  </div>
                </div>
              </div>

              {/* Actions — 三个动作在窄屏各占一行，命中区统一 ≥44px */}
              <div className="mt-auto flex flex-col gap-3 sm:flex-row">
                <Link href="/contact" className="inline-flex min-h-11 flex-1 items-center justify-center rounded-2xl bg-zinc-900 px-6 py-3.5 text-sm font-semibold text-white transition-all hover:bg-zinc-800 active:scale-[0.98]">{t('products.getQuote')}</Link>
                <button type="button" onClick={handleCustomize} className={`${secondaryButton} bg-white`}>{t('products.customize')}</button>
                <Link href="/download" className={`${secondaryButton} bg-white`}>
                  <svg aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                  {t('productDetail.downloads')}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Related Products */}
      {relatedProducts.length > 0 && (
        <section className="bg-zinc-50 py-24">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            <div className="mb-12">
              <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 md:text-3xl">{t('products.relatedProducts')}</h2>
              <p className="mt-2 text-sm text-zinc-600">{t('productDetail.relatedHint')}</p>
            </div>
            {/* 3 列：与列表页的 2 列 zig-zag 刻意区分——这里是详情页的次要推荐位 */}
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
              {relatedProducts.map((rp) => (
                <ProductCard
                  key={rp.id}
                  product={rp}
                  lang={lang}
                  imageSizes="(min-width: 1280px) 224px, (min-width: 640px) 40vw, 40vw"
                />
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
