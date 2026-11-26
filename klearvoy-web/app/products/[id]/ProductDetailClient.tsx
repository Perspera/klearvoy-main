'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import type { ProductResponse } from '@/lib/api';
import { productCategoryLabel, productDescription, productDisplayName, productImages, productSpecs, productStyleLabel, productTitleRepeatsModel, seriesKeyFromProduct, seriesLabelFromProduct } from '@/lib/catalog';
import { formatCount } from '@/lib/format';
import { unoptimizeImage } from '@/lib/image-optimization';
import ProductCard, { productCardGridClassName } from '@/components/products/ProductCard';
import { useFocusTrap } from '@/lib/useFocusTrap';
import { ChartPie, ChevronEnd, ChevronStart, Download, Envelope, MagnifyingGlassPlus, XMark } from '@/components/icons';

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
  // 「放大」打开全屏灯箱（此前只是把 padding 从 32 切到 16，名不副实）。
  const [lightboxOpen, setLightboxOpen] = React.useState(false);
  const lightboxRef = React.useRef<HTMLDivElement>(null);
  // 与 Download 预览 / EmailCaptureModal 同一套：焦点进弹层、Tab 不逃出、关闭时还给打开者。
  useFocusTrap(lightboxRef, lightboxOpen);
  // KV-32：默认选中 `isDefault` 的变体，而不是固定第 0 个。
  // 后端只按 sortOrder,id 排序（isDefault 不保证在首位），表单又把行下标写成 sortOrder，
  // 故「第 2 行勾成默认」时旧写法会展示第 1 行的规格。
  const variants = product.variants ?? [];
  const defaultVariantIndex = variants.findIndex((v) => v.isDefault === true);
  const [selectedVariant, setSelectedVariant] = React.useState(defaultVariantIndex > 0 ? defaultVariantIndex : 0);

  const productName = productDisplayName(product, lang);
  // 系列名已迁到翻译表（seriesTranslations）：chip 显示、参数表、询价预填三处共用同一个本地化值。
  const seriesLabel = seriesLabelFromProduct(product, lang);
  // T03 起：类目 / 风格系列也可空，按语言取本地化名（无则空串 → 不渲染该 chip）。
  const categoryLabel = productCategoryLabel(product, lang);
  const styleLabel = productStyleLabel(product, lang);
  // B11：产品自带的正文描述（可空）。为空则不渲染段落——空描述是合法状态，
  // 与 SEO 回退（page.tsx）用的是同一个取值函数，保证正文与 metadata 一致。
  const description = productDescription(product, lang);
  const allImages = productImages(product);
  const specs = productSpecs(product, t, lang);
  const hasImages = allImages.length > 0;
  // activeImage 在图片列表变短时可能越界（客户端二次导航不会重置 state）。
  const safeIndex = activeImage < allImages.length ? activeImage : 0;
  // `?? ''`：无图（`hasImages` 为假）时 `allImages[safeIndex]` 就是 undefined，
  // 旧写法靠 `hasImages ?` 三元挡住类型，但那条判据在类型系统里并没有把索引收窄 —— 这里显式归一。
  const currentImage = allImages[safeIndex] ?? '';
  const showPager = allImages.length > 1;

  // 变体选择器：正常情况下后端保证每个产品至少 1 个变体（无规格分化时 = 1 个默认变体）。
  // 但历史零变体数据可能让响应**省略 `variants` 键**（契约与本地类型均为可选，见
  // lib/contract.ts#ProductItem），故这里必须 `?? []` 兜底——否则详情页会直接崩。
  const safeVariant = variants.length > 0 && selectedVariant < variants.length ? selectedVariant : 0;
  const currentVariant = variants.length > 0 ? variants[safeVariant] : null;
  /** 变体按钮文案：规格原文 → 安装方式代码 → "标准"。 */
  const variantLabel = (variant: NonNullable<ProductResponse['variants']>[number]) =>
    (variant.sizeText ?? '').trim() || (variant.installMethodCode ?? '').trim() || t('productDetail.variantDefault');
  const currentVariantDetail = currentVariant
    ? [(currentVariant.sizeText ?? '').trim(), (currentVariant.installMethodCode ?? '').trim()].filter((v) => v !== '').join(' · ')
    : '';

  const goTo = (index: number) => {
    setActiveImage(index);
    setLightboxOpen(false);
  };
  const goPrev = () => goTo(safeIndex === 0 ? allImages.length - 1 : safeIndex - 1);
  const goNext = () => goTo((safeIndex + 1) % allImages.length);

  const handleCustomize = () => {
    // type=custom 显式声明预填类型（同 ProductsClient：靠嗅探文案的旧做法只在中文/英文下生效）。
    router.push(`/contact?type=custom&subject=${encodeURIComponent(t('contact.subjects.custom'))}&message=${encodeURIComponent(t('productDetail.customizeMessage', { name: productName, code: product.companyCode }))}`);
  };

  // 灯箱：Escape 关闭 + 打开期间锁背景滚动（与 Download 预览 / 后台抽屉同一口径）。
  // 保存原值再还原，别直接写 ''，免得抹掉别的组件设过的 overflow。
  React.useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightboxOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previous;
    };
  }, [lightboxOpen]);

  /**
   * 「咨询此系列」：系列 chip 旁边直接开一条询价路径，落到联系页并预填系列名与 slug。
   *
   * 为什么显式传 `?type=project`：联系页的预填解析（`lib/contact-prefill.ts`）此前靠**嗅探
   * 预填文案的语言**判断类型，于是只有中文/英文能命中，其余 8 种语言下"咨询类型"下拉框
   * 与提示条都不生效——案例页发的 'Project Inquiry'（英文）也从来没命中过。现在类型由发起页
   * 显式声明，文案嗅探只作旧链接兜底。**别再退回嗅探**。
   *
   * 为什么把 slug 也带上：slug 各语言一致（`one-bar`/`gola-c`…），销售据此能唯一定位系列，
   * 而正文里的显示名会随访客语言变化（中文访客看到"1条形"，俄语访客看到 "1-Bar Handle Series"）。
   */
  const seriesKey = seriesKeyFromProduct(product);
  const seriesInquiryHref = `/contact?type=project&subject=${encodeURIComponent(t('contact.subjects.inquiry'))}&message=${encodeURIComponent(t('productDetail.seriesInquiryMessage', { series: seriesLabelFromProduct(product, lang), slug: seriesKey }))}`;

  const secondaryButton = 'btn-secondary flex-1';
  const sku = (product.companyCode || '').trim();
  const nameRepeatsModel = productTitleRepeatsModel(productName, sku);
  const placeholderLabel = sku !== '' ? sku : productName;

  return (
    <div className="min-h-dvh bg-white">
      <section className="bg-white">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          {/* Breadcrumb — 与 page.tsx 输出的 BreadcrumbList JSON-LD 一一对应 */}
          <nav aria-label={t('a11y.breadcrumb')} className="py-6 text-sm text-[var(--muted)]">
            <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <li>
                <Link href="/" className="transition-colors hover:text-ink">{t('productDetail.home')}</Link>
              </li>
              <li aria-hidden="true">/</li>
              <li>
                <Link href="/products" className="transition-colors hover:text-ink">{t('nav.products')}</Link>
              </li>
              <li aria-hidden="true">/</li>
              <li aria-current="page" className="font-medium text-ink">{productName}</li>
            </ol>
          </nav>

          <div className="grid grid-cols-1 items-start gap-10 pb-28 lg:grid-cols-[1.1fr_0.9fr] lg:gap-10 lg:pb-16">
            {/* Gallery — 3/5 on desktop */}
            <div className="lg:sticky lg:top-nav lg:self-start">
              <div
                role="group"
                aria-label={t('productDetail.gallery')}
                className="relative mb-4 aspect-[4/3] overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)]">
                {hasImages ? (
                  <>
                    <Image
                      src={currentImage}
                      alt={t('productDetail.imageN', { name: productName, index: safeIndex + 1 })}
                      fill
                      /* 实际渲染盒：lg 以上是 5 栏栅格里的 3 栏（约 704px），以下满宽。 */
                      sizes="(min-width: 1024px) 704px, 100vw"
                      className="object-contain"
                      preload
                      unoptimized={unoptimizeImage(currentImage)}
                    />

                    {/* 放大按钮打开全屏灯箱：真实放大看五金细节，不再只是切 padding。
                        aria-haspopup/expanded 让读屏知道它会开弹层。 */}
                    <button
                      type="button"
                      onClick={() => setLightboxOpen(true)}
                      aria-haspopup="dialog"
                      aria-expanded={lightboxOpen}
                      className="absolute end-3 top-3 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white/90 text-zinc-700 shadow-sm transition-colors hover:bg-white hover:text-zinc-900"
                      aria-label={t('productDetail.zoomIn')}
                      title={t('productDetail.zoomIn')}
                    >
                      <MagnifyingGlassPlus size={20} />
                    </button>

                    {showPager && (
                      <>
                        <button
                          type="button"
                          onClick={goPrev}
                          aria-label={t('productDetail.prevImage')}
                          className="absolute start-3 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/90 text-zinc-700 shadow-lg transition-colors hover:bg-white hover:text-zinc-900">
                          <ChevronStart size={20} />
                        </button>
                        <button
                          type="button"
                          onClick={goNext}
                          aria-label={t('productDetail.nextImage')}
                          className="absolute end-3 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/90 text-zinc-700 shadow-lg transition-colors hover:bg-white hover:text-zinc-900">
                          <ChevronEnd size={20} />
                        </button>
                        {/* 切图时读屏可听到当前进度；视觉上仍是一个安静的小角标。 */}
                        <span
                          aria-live="polite"
                          className="absolute bottom-4 end-4 rounded-full bg-black/60 px-2.5 py-1 text-xs tabular-nums text-white">
                          {formatCount(safeIndex + 1, lang)} / {formatCount(allImages.length, lang)}
                        </span>
                      </>
                    )}
                  </>
                ) : (
                  <div className="flex h-full w-full items-center justify-center px-8">
                    <span aria-hidden="true" className="line-clamp-3 text-center font-display text-h2 font-semibold uppercase tracking-[0.08em] text-ink">
                      {placeholderLabel}
                    </span>
                  </div>
                )}
              </div>

              {showPager && (
                <ul className="grid grid-cols-4 gap-2.5 overflow-x-auto pb-2 sm:grid-cols-4">
                  {allImages.map((url, i) => (
                    <li key={`${url}-${i}`} className="shrink-0">
                      <button
                        type="button"
                        onClick={() => goTo(i)}
                        aria-current={i === safeIndex ? 'true' : undefined}
                        aria-label={t('productDetail.imageN', { name: productName, index: i + 1 })}
                        className={`relative block aspect-square w-full cursor-pointer overflow-hidden rounded-2xl border-2 transition-all ${i === safeIndex ? 'border-accent opacity-100' : 'border-transparent opacity-60 hover:opacity-100'}`}>
                        <Image src={url} alt="" fill className="object-cover" sizes="64px" unoptimized={unoptimizeImage(url)} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Info — 2/5 on desktop */}
            <div className="flex flex-col">
              {(categoryLabel !== '' || styleLabel !== '' || seriesLabel !== '') && (
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  {/* 类目 / 风格系列：SPU 级静态属性，只展示（筛选入口在列表页筛选条）。 */}
                  {categoryLabel !== '' && (
                    <span className="inline-flex min-h-11 items-center rounded-full bg-[var(--surface-tint)] px-3 font-display text-[11px] font-medium text-accent-deep">
                      {categoryLabel}
                    </span>
                  )}
                  {styleLabel !== '' && (
                    <span className="inline-flex min-h-11 items-center rounded-full bg-[var(--surface-tint)] px-3 font-display text-[11px] font-medium text-accent-deep">
                      {styleLabel}
                    </span>
                  )}
                  {seriesLabel !== '' && (
                    <>
                      <Link
                        // URL 用系列的 slug（各语言一致）；旧数据没有 slug 时回退中文名
                        href={`/series/${encodeURIComponent(seriesKey)}`}
                        className="inline-flex min-h-11 items-center rounded-full bg-[var(--surface-tint)] px-3 font-display text-[11px] font-medium text-accent-deep transition-colors hover:bg-accent-soft">
                        {seriesLabel}
                      </Link>
                      {/* 系列 chip 只负责"看该系列的产品"，这里补一条"直接问该系列"——
                          两条路紧挨着，访客不必先跳到列表页再找联系方式。 */}
                      <Link
                        href={seriesInquiryHref}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--border)] px-3 font-display text-[11px] font-medium text-[var(--slate)] transition-colors hover:border-accent hover:text-accent-deep">
                        <Envelope size={14} />
                        {t('productDetail.inquireSeries')}
                      </Link>
                    </>
                  )}
                </div>
              )}
              {sku !== '' && !nameRepeatsModel && (
                <p className="mb-2 font-display text-caption font-semibold uppercase tracking-[0.1em] text-accent">{sku}</p>
              )}
              <h1 className="mb-3 scroll-mt-nav text-h2 text-ink md:text-h2-lg">{productName}</h1>

              {/* 正文描述（B11）：非空才渲染。样式沿用同文件既有段落（text-sm / text-zinc-700），不引入新档位。 */}
              {description !== '' && (
                <p className="mb-8 text-sm leading-relaxed text-[var(--muted)]">{description}</p>
              )}

              {/* Specs */}
              {specs.length > 0 && (
                <div className="mb-8">
                  <h2 className="mb-3 text-xs font-medium uppercase tracking-[0.2em] text-zinc-500">{t('productDetail.specsTitle')}</h2>
                  <dl className="mb-0">
                    {specs.map((spec) => (
                      <div key={spec.key} className="grid grid-cols-[38%_1fr] gap-4 border-b border-[var(--border-soft)] py-2.5 last:border-b-0">
                        <dt className="text-sm font-medium text-[var(--muted)]">{spec.label}</dt>
                        <dd className="text-sm tabular-nums text-ink">{spec.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}

              {/* 变体选择器（SKU 层：规格 × 安装方式）。
                  每个产品至少 1 个变体；无规格分化时只有 1 个默认变体（按钮显示"标准"）。
                  变体只切换规格/安装方式的展示——材质/表面处理是 SPU 级列表（在参数表里），
                  图片本轮也是 SPU 级（product_images.variant_id 留空）。 */}
              {variants.length > 0 && (
                <div className="mb-8">
                  <h2 className="mb-3 text-xs font-medium uppercase tracking-[0.2em] text-zinc-500">{t('productDetail.variantsTitle')}</h2>
                  <div className="flex flex-wrap gap-2" role="group" aria-label={t('productDetail.variantsTitle')}>
                    {variants.map((variant, i) => (
                      <button
                        key={variant.id ?? i}
                        type="button"
                        onClick={() => setSelectedVariant(i)}
                        aria-pressed={i === safeVariant}
                        className={i === safeVariant ? 'chip chip-on' : 'chip'}>
                        {variantLabel(variant)}
                      </button>
                    ))}
                  </div>
                  {currentVariantDetail !== '' && (
                    <p className="mt-3 text-sm text-zinc-600">{currentVariantDetail}</p>
                  )}
                </div>
              )}

              {/* Customization banner */}
              <div className="mb-8 rounded-2xl border border-[color-mix(in_srgb,var(--warning)_30%,transparent)] bg-[var(--warning-soft)] p-5">
                <div className="flex items-start gap-3">
                  <ChartPie size={20} className="mt-0.5 shrink-0 text-[var(--warning)]" />
                  <div>
                    <p className="mb-1 text-sm font-semibold text-zinc-900">{t('productDetail.customizationAvailable')}</p>
                    <p className="text-xs leading-relaxed text-zinc-700">{t('productDetail.customizationDescription')}</p>
                  </div>
                </div>
              </div>

              {/* Actions — 三个动作在窄屏各占一行，命中区统一 ≥44px */}
              <div className="mt-auto flex flex-col gap-3 sm:flex-row">
                <Link href="/contact" className="btn-primary flex-1">{t('products.getQuote')}</Link>
                <button type="button" onClick={handleCustomize} className={`${secondaryButton} bg-white`}>{t('products.customize')}</button>
                <Link href="/download" className="btn-secondary flex-1">
                  <Download size={16} />
                  {t('productDetail.downloads')}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Related Products */}
      {relatedProducts.length > 0 && (
        <section className="bg-[var(--surface)] py-24">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            <div className="mb-12">
              <h2 className="text-h2 text-ink md:text-h2-lg">{t('products.relatedProducts')}</h2>
              <p className="mt-2 text-sm text-[var(--muted)]">{t('productDetail.relatedHint')}</p>
            </div>
            {/* 与列表页同一套竖卡网格，避免相关推荐再退回横卡多列。 */}
            <div className={productCardGridClassName}>
              {relatedProducts.map((rp) => (
                <ProductCard key={rp.id} product={rp} lang={lang} />
              ))}
            </div>
          </div>
        </section>
      )}
      {/* 手机端底部常驻操作：询盘入口全程可见，避免滚 2–3 屏才看到主 CTA。
          lg 以上信息栏里已有完整三按钮组，这里只补窄屏。 */}
      <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 border-t border-[var(--border)] bg-white/95 px-4 py-3 shadow-[0_-8px_24px_rgba(18,22,26,0.08)] backdrop-blur-sm lg:hidden">
        <Link href="/contact" className="btn-primary flex-1">{t('products.getQuote')}</Link>
        <button type="button" onClick={handleCustomize} className="btn-secondary flex-1">{t('products.customize')}</button>
      </div>

      {/* 全屏灯箱：真实放大看五金细节。焦点陷阱 / Esc / 背景锁滚同 Download 预览。 */}
      {lightboxOpen && hasImages && (
        <div
          ref={lightboxRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={t('productDetail.zoomIn')}
          className="fixed inset-0 z-[60] flex flex-col bg-black/90 backdrop-blur-sm"
          onClick={() => setLightboxOpen(false)}>
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label={t('download.closePreview')}
            className="absolute end-4 top-4 z-10 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20">
            <XMark size={24} />
          </button>
          <div className="flex min-h-0 flex-1 items-center justify-center p-4" onClick={e => e.stopPropagation()}>
            <Image
              src={currentImage}
              alt={t('productDetail.imageN', { name: productName, index: safeIndex + 1 })}
              width={1600}
              height={1600}
              className="max-h-full max-w-full object-contain"
              unoptimized={unoptimizeImage(currentImage)}
            />
          </div>
          {/* 灯箱内也能翻页，放大看细节时不必关掉再切。 */}
          {showPager && (
            <div className="flex items-center justify-center gap-4 pb-6" onClick={e => e.stopPropagation()}>
              <button type="button" onClick={goPrev} aria-label={t('productDetail.prevImage')} className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20">
                <ChevronStart size={20} />
              </button>
              <span className="text-sm tabular-nums text-white/80" aria-live="polite">
                {formatCount(safeIndex + 1, lang)} / {formatCount(allImages.length, lang)}
              </span>
              <button type="button" onClick={goNext} aria-label={t('productDetail.nextImage')} className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20">
                <ChevronEnd size={20} />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
