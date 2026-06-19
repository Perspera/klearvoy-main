'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import type { ProductResponse } from '@/lib/api';

export default function ProductDetailClient({ product, relatedProducts }: { product: ProductResponse; relatedProducts: ProductResponse[] }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const isZh = i18n.language === 'zh';
  const [activeImage, setActiveImage] = React.useState(0);

  const productName = isZh ? product.nameCn : product.nameEn;
  const allImages = product.images && product.images.length > 0 ? product.images : (product.imagePath ? [product.imagePath] : []);

  const handleCustomize = () => {
    router.push(`/contact?subject=${encodeURIComponent(`${isZh ? '定制' : 'Customize'} - ${productName}`)}&message=${encodeURIComponent(isZh ? `我想定制产品：${productName}\n编码：${product.companyCode}\n\n请告诉我更多细节...` : `I'd like to customize: ${productName}\nCode: ${product.companyCode}\n\nPlease tell me more details...`)}`);
  };

  return (
    <div className="min-h-screen bg-white">
      <section className="bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          {/* Breadcrumb */}
          <nav className="py-6 text-sm text-zinc-400">
            <Link href="/" className="hover:text-zinc-900 transition-colors">{isZh ? '首页' : 'Home'}</Link>
            <span className="mx-2 text-zinc-300">/</span>
            <Link href="/products" className="hover:text-zinc-900 transition-colors">{t('nav.products')}</Link>
            <span className="mx-2 text-zinc-300">/</span>
            <span className="text-zinc-600">{productName}</span>
          </nav>

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-12 pb-16">
            {/* Gallery — 3/5 on desktop */}
            <div className="lg:col-span-3 lg:sticky lg:top-24 lg:self-start">
              <div className="relative aspect-square bg-zinc-50 rounded-2xl overflow-hidden mb-4">
                {allImages.length > 0 ? (
                  <>
                    <Image src={allImages[activeImage]} alt={`${productName} ${activeImage + 1}`} fill className="object-contain p-4 cursor-pointer" priority unoptimized={allImages[activeImage].startsWith('http')} onClick={() => setActiveImage((activeImage + 1) % allImages.length)} />
                    {allImages.length > 1 && (
                      <>
                        <button onClick={e => { e.stopPropagation(); setActiveImage(activeImage === 0 ? allImages.length - 1 : activeImage - 1); }}
                          className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full flex items-center justify-center bg-white/80 hover:bg-white shadow-lg transition-opacity cursor-pointer">
                          <svg className="w-5 h-5 text-zinc-700" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
                        </button>
                        <button onClick={e => { e.stopPropagation(); setActiveImage((activeImage + 1) % allImages.length); }}
                          className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full flex items-center justify-center bg-white/80 hover:bg-white shadow-lg transition-opacity cursor-pointer">
                          <svg className="w-5 h-5 text-zinc-700" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                        </button>
                      </>
                    )}
                    {allImages.length > 1 && <span className="absolute bottom-4 right-4 text-xs px-2.5 py-1 rounded-full bg-black/50 text-white">{activeImage + 1} / {allImages.length}</span>}
                  </>
                ) : (
                  <div className="w-full h-full flex items-center justify-center"><svg className="w-20 h-20 text-zinc-200" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg></div>
                )}
              </div>
              {allImages.length > 1 && (
                <div className="flex gap-2 overflow-x-auto pb-2">
                  {allImages.map((url, i) => (
                    <button key={i} onClick={() => setActiveImage(i)}
                      className={`relative w-[72px] h-[72px] shrink-0 rounded-xl overflow-hidden transition-all ${i === activeImage ? 'ring-2 ring-zinc-900 ring-offset-2' : 'opacity-50 hover:opacity-90'}`}>
                      <Image src={url} alt={`缩略图 ${i + 1}`} fill className="object-cover" sizes="72px" unoptimized={url.startsWith('http')} />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Info — 2/5 on desktop */}
            <div className="lg:col-span-2 flex flex-col">
              {product.seriesName && <span className="inline-block self-start bg-zinc-50 text-zinc-600 text-xs font-medium px-3 py-1.5 rounded-lg mb-4">{product.seriesName}</span>}
              <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-zinc-900 mb-2">{productName}</h1>
              <p className="text-sm text-zinc-400 mb-8">{isZh ? '编码' : 'Code'}: {product.companyCode}</p>

              {/* Specs */}
              <div className="grid grid-cols-2 gap-3 mb-8">
                {(product.materialName || product.material) && <Spec label={t('products.material')} value={product.materialName || product.material} />}
                {(product.installationMethodName || product.installationMethod) && <Spec label={isZh ? '安装方式' : 'Installation'} value={product.installationMethodName || product.installationMethod} />}
                {product.subtype && <Spec label={isZh ? '子类型' : 'Subtype'} value={product.subtype} />}
                {product.status && <Spec label={isZh ? '状态' : 'Status'} value={product.status} highlight={product.status === '正常' || product.status === 'ACTIVE'} />}
              </div>

              {product.remark && (
                <div className="mb-8">
                  <h3 className="text-xs font-medium uppercase tracking-wider text-zinc-400 mb-2">{isZh ? '备注' : 'Notes'}</h3>
                  <p className="text-zinc-500 text-sm leading-relaxed">{product.remark}</p>
                </div>
              )}

              {/* Customization banner */}
              <div className="bg-amber-50 border border-amber-100 rounded-2xl p-5 mb-8">
                <div className="flex items-start gap-3">
                  <svg className="w-5 h-5 text-amber-600 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 3.055A9.001 9.001 0 1020.945 13H11V3.055z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.488 9H15V3.512A9.025 9.025 0 0120.488 9z" /></svg>
                  <div>
                    <p className="text-sm font-semibold text-zinc-900 mb-1">{isZh ? '支持定制' : 'Customization Available'}</p>
                    <p className="text-xs text-zinc-500">{isZh ? '支持尺寸、材质、表面处理等定制需求，联系我们的销售团队获取专属方案。' : 'We support custom dimensions, materials, and finishes. Contact our sales team for a tailored solution.'}</p>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex flex-col sm:flex-row gap-3 mt-auto">
                <Link href="/contact" className="flex-1 bg-zinc-900 text-white px-6 py-3.5 text-sm font-semibold rounded-2xl hover:bg-zinc-800 transition-all text-center">{t('products.getQuote')}</Link>
                <button onClick={handleCustomize} className="flex-1 bg-white border border-zinc-200 text-zinc-900 px-6 py-3.5 text-sm font-semibold rounded-2xl hover:bg-zinc-50 transition-all cursor-pointer">{t('products.customize')}</button>
                <Link href="/download" className="flex-1 inline-flex items-center justify-center gap-2 border border-zinc-200 text-zinc-900 px-6 py-3.5 text-sm font-semibold rounded-2xl hover:bg-zinc-50 transition-all">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                  {isZh ? '下载资料' : 'Downloads'}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Related Products — 2-col zig-zag */}
      {relatedProducts.length > 0 && (
        <section className="py-24 bg-zinc-50">
          <div className="max-w-7xl mx-auto px-6 lg:px-8">
            <div className="mb-12">
              <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-zinc-900">{t('products.relatedProducts')}</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {relatedProducts.map(rp => {
                const rpName = isZh ? rp.nameCn : rp.nameEn;
                return (
                  <Link key={rp.id} href={`/products/${rp.id}`}
                    className="group flex flex-col sm:flex-row gap-4 bg-white rounded-2xl border border-zinc-100 p-4 hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.08)] transition-all duration-300">
                    <div className="sm:w-44 h-44 shrink-0 rounded-xl overflow-hidden bg-zinc-50 relative">
                      {rp.imagePath ? (
                        <Image src={rp.imagePath} alt={rpName} fill className="object-cover group-hover:scale-105 transition-transform duration-500" sizes="176px" quality={85} loading="lazy" unoptimized={rp.imagePath.startsWith('http')} />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center"><svg className="w-10 h-10 text-zinc-200" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg></div>
                      )}
                    </div>
                    <div className="flex flex-col justify-center flex-1 min-w-0 py-1">
                      <h3 className="text-base font-semibold text-zinc-900 mb-1 line-clamp-2">{rpName}</h3>
                      <p className="text-sm text-zinc-400 line-clamp-1">{rp.seriesName}{(rp.materialName || rp.material) ? ` · ${rp.materialName || rp.material}` : ''}</p>
                      <span className="text-sm font-medium text-zinc-600 mt-3 group-hover:underline">{t('products.viewDetails')} &rarr;</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function Spec({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="bg-zinc-50 rounded-xl p-4">
      <p className="text-xs text-zinc-400 mb-1">{label}</p>
      <p className={`font-semibold text-sm ${highlight ? 'text-emerald-600' : 'text-zinc-700'}`}>{value}</p>
    </div>
  );
}
