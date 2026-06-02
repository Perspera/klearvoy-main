'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import type { ProductResponse } from '@/lib/api';

export default function ProductDetailClient({
  product,
  relatedProducts,
}: {
  product: ProductResponse;
  relatedProducts: ProductResponse[];
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const isZh = i18n.language === 'zh';

  const productName = isZh ? product.nameCn : product.nameEn;

  const handleCustomize = () => {
    const subject = `${isZh ? '定制' : 'Customize'} - ${productName}`;
    const message = isZh
      ? `我想定制产品：${productName}\n编码：${product.companyCode}\n\n请告诉我更多细节...`
      : `I'd like to customize: ${productName}\nCode: ${product.companyCode}\n\nPlease tell me more details...`;
    const url = `/contact?subject=${encodeURIComponent(subject)}&message=${encodeURIComponent(message)}`;
    router.push(url);
  };

  const getRelatedProductName = (p: ProductResponse) =>
    isZh ? p.nameCn : p.nameEn;

  return (
    <div className="min-h-screen bg-background">
      {/* Breadcrumb + Product Showcase */}
      <section className="bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          {/* Breadcrumb */}
          <nav className="py-6 text-sm text-gray-400">
            <Link href="/" className="hover:text-accent transition-colors">
              {isZh ? '首页' : 'Home'}
            </Link>
            <span className="mx-2">/</span>
            <Link href="/products" className="hover:text-accent transition-colors">
              {t('nav.products')}
            </Link>
            <span className="mx-2">/</span>
            <span className="text-primary">{productName}</span>
          </nav>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-16 pb-16">
            {/* Product Image */}
            <div className="relative aspect-square lg:aspect-auto lg:h-[520px] bg-card-bg rounded-2xl overflow-hidden border border-gray-100">
              {product.imagePath ? (
                <Image
                  src={product.imagePath}
                  alt={productName}
                  fill
                  className="object-contain p-4"
                  priority
                  unoptimized={product.imagePath.startsWith('http')}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gray-100">
                  <svg
                    className="w-24 h-24 text-gray-300"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.5}
                      d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                    />
                  </svg>
                </div>
              )}
            </div>

            {/* Product Info */}
            <div className="flex flex-col">
              {/* Series Badge */}
              {product.seriesName && (
                <span className="inline-block self-start bg-accent/10 text-accent-dark text-xs font-semibold px-3 py-1 rounded-full mb-4 tracking-wider">
                  {product.seriesName}
                </span>
              )}

              <h1 className="text-3xl md:text-4xl font-heading font-bold text-primary mb-3">
                {productName}
              </h1>

              <p className="text-sm text-gray-400 mb-8">
                {isZh ? '编码' : 'Code'}: {product.companyCode}
              </p>

              {/* Spec Cards Grid */}
              <div className="grid grid-cols-2 gap-3 mb-8">
                {(product.materialName || product.material) && (
                  <div className="bg-card-bg rounded-xl p-4">
                    <p className="text-xs text-gray-400 mb-1">{t('products.material')}</p>
                    <p className="font-semibold text-primary text-sm">{product.materialName || product.material}</p>
                  </div>
                )}
                {(product.installationMethodName || product.installationMethod) && (
                  <div className="bg-card-bg rounded-xl p-4">
                    <p className="text-xs text-gray-400 mb-1">{isZh ? '安装方式' : 'Installation'}</p>
                    <p className="font-semibold text-primary text-sm">{product.installationMethodName || product.installationMethod}</p>
                  </div>
                )}
                {product.subtype && (
                  <div className="bg-card-bg rounded-xl p-4">
                    <p className="text-xs text-gray-400 mb-1">{isZh ? '子类型' : 'Subtype'}</p>
                    <p className="font-semibold text-primary text-sm">{product.subtype}</p>
                  </div>
                )}
                {product.status && (
                  <div className="bg-card-bg rounded-xl p-4">
                    <p className="text-xs text-gray-400 mb-1">{isZh ? '状态' : 'Status'}</p>
                    <p className={`font-semibold text-sm ${
                      product.status === '正常' || product.status === 'ACTIVE'
                        ? 'text-green-600'
                        : 'text-gray-500'
                    }`}>
                      {product.status}
                    </p>
                  </div>
                )}
              </div>

              {/* Remark */}
              {product.remark && (
                <div className="mb-8">
                  <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-2">
                    {isZh ? '备注' : 'Notes'}
                  </h3>
                  <p className="text-secondary leading-relaxed text-sm">
                    {product.remark}
                  </p>
                </div>
              )}

              {/* Customization Banner */}
              <div className="bg-accent/5 border border-accent/20 rounded-xl p-5 mb-8">
                <div className="flex items-start gap-3">
                  <svg className="w-5 h-5 text-accent mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 3.055A9.001 9.001 0 1020.945 13H11V3.055z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.488 9H15V3.512A9.025 9.025 0 0120.488 9z" />
                  </svg>
                  <div>
                    <p className="text-sm font-semibold text-primary mb-1">
                      {isZh ? '支持定制' : 'Customization Available'}
                    </p>
                    <p className="text-xs text-secondary">
                      {isZh
                        ? '支持尺寸、材质、表面处理等定制需求，联系我们的销售团队获取专属方案。'
                        : 'We support custom dimensions, materials, and finishes. Contact our sales team for a tailored solution.'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row gap-3 mt-auto">
                <Link
                  href="/contact"
                  className="flex-1 bg-primary text-white px-6 py-3.5 text-sm font-semibold tracking-wider hover:bg-secondary transition-smooth cursor-pointer text-center rounded-full"
                >
                  {t('products.getQuote')}
                </Link>
                <button
                  onClick={handleCustomize}
                  className="flex-1 bg-accent text-white px-6 py-3.5 text-sm font-semibold tracking-wider hover:bg-accent-dark transition-smooth cursor-pointer rounded-full"
                >
                  {t('products.customize')}
                </button>
                <Link
                  href="/download"
                  className="flex-1 inline-flex items-center justify-center gap-2 border-2 border-gray-200 text-primary px-6 py-3.5 text-sm font-semibold tracking-wider hover:border-primary transition-smooth cursor-pointer rounded-full"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  {isZh ? '下载资料' : 'Downloads'}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Related Products */}
      {relatedProducts.length > 0 && (
        <section className="py-24 bg-card-bg">
          <div className="max-w-7xl mx-auto px-6 lg:px-8">
            <h2 className="text-3xl font-heading text-primary mb-12 text-center">
              {t('products.relatedProducts')}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {relatedProducts.map((relatedProduct) => (
                <Link
                  key={relatedProduct.id}
                  href={`/products/${relatedProduct.id}`}
                  className="group block bg-white rounded-2xl overflow-hidden shadow-sm hover:shadow-lg transition-shadow duration-300 border border-gray-100"
                >
                  <div className="relative h-64 overflow-hidden bg-gray-50">
                    {relatedProduct.imagePath ? (
                      <Image
                        src={relatedProduct.imagePath}
                        alt={getRelatedProductName(relatedProduct)}
                        fill
                        className="object-cover group-hover:scale-105 transition-transform duration-500"
                        sizes="(max-width: 768px) 100vw, 33vw"
                        quality={85}
                        loading="lazy"
                        unoptimized={relatedProduct.imagePath.startsWith('http')}
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gray-100">
                        <svg
                          className="w-12 h-12 text-gray-300"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={1.5}
                            d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                          />
                        </svg>
                      </div>
                    )}
                  </div>
                  <div className="p-4">
                    <h3 className="text-lg font-heading font-semibold text-primary mb-2 line-clamp-2">
                      {getRelatedProductName(relatedProduct)}
                    </h3>
                    <p className="text-sm text-secondary mb-4 line-clamp-1">
                      {relatedProduct.seriesName}
                      {(relatedProduct.materialName || relatedProduct.material) ? ` · ${relatedProduct.materialName || relatedProduct.material}` : ''}
                    </p>
                    <span className="inline-flex items-center text-sm font-medium text-accent-dark group-hover:text-accent transition-colors">
                      {t('products.viewDetails')} →
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
