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
  const productDescription = isZh
    ? `${product.seriesName || ''} - ${product.material || ''} ${product.subtype || ''}`.trim()
    : `${product.seriesName || ''} - ${product.material || ''} ${product.subtype || ''}`.trim();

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
      {/* Hero Banner */}
      <section className="relative h-[50vh] flex items-center">
        <div className="absolute inset-0">
          {product.imagePath ? (
            <Image
              src={product.imagePath}
              alt={productName}
              fill
              className="object-cover"
              priority
              unoptimized={product.imagePath.startsWith('http')}
            />
          ) : (
            <div className="w-full h-full bg-gray-200" />
          )}
          <div className="absolute inset-0 bg-black/50"></div>
        </div>
        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 w-full">
          <h1 className="text-5xl md:text-6xl font-heading text-white">
            {productName}
          </h1>
          <p className="text-white/80 mt-4 text-lg">
            {product.seriesName}
          </p>
        </div>
      </section>

      {/* Product Details */}
      <section className="py-24 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16">
            {/* Product Image */}
            <div className="relative h-[500px] bg-card-bg rounded-lg overflow-hidden">
              {product.imagePath ? (
                <Image
                  src={product.imagePath}
                  alt={productName}
                  fill
                  className="object-contain"
                  unoptimized={product.imagePath.startsWith('http')}
                  loading="lazy"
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
            <div>
              <h2 className="text-3xl font-heading text-primary mb-2">
                {productName}
              </h2>
              {productDescription && (
                <p className="text-secondary leading-relaxed mb-2">
                  {productDescription}
                </p>
              )}
              <p className="text-sm text-gray-400 mb-8">
                {isZh ? '编码' : 'Code'}: {product.companyCode}
              </p>

              {/* Key Specs */}
              <div className="mb-8 space-y-3">
                <h3 className="text-lg font-heading text-primary mb-4">
                  {t('products.technicalSpecs')}
                </h3>

                {product.seriesName && (
                  <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-secondary font-medium">
                      {isZh ? '产品系列' : 'Series'}
                    </span>
                    <span className="text-primary">{product.seriesName}</span>
                  </div>
                )}

                {product.material && (
                  <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-secondary font-medium">
                      {t('products.material')}
                    </span>
                    <span className="text-primary">{product.material}</span>
                  </div>
                )}

                {product.installationMethod && (
                  <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-secondary font-medium">
                      {isZh ? '安装方式' : 'Installation'}
                    </span>
                    <span className="text-primary">
                      {product.installationMethod}
                    </span>
                  </div>
                )}

                {product.subtype && (
                  <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-secondary font-medium">
                      {isZh ? '子类型' : 'Subtype'}
                    </span>
                    <span className="text-primary">{product.subtype}</span>
                  </div>
                )}

                {product.status && (
                  <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-secondary font-medium">
                      {isZh ? '状态' : 'Status'}
                    </span>
                    <span
                      className={`font-medium ${
                        product.status === '正常' || product.status === 'ACTIVE'
                          ? 'text-green-600'
                          : 'text-gray-500'
                      }`}
                    >
                      {product.status}
                    </span>
                  </div>
                )}

                {product.creator && (
                  <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-secondary font-medium">
                      {isZh ? '创建人' : 'Created By'}
                    </span>
                    <span className="text-primary">{product.creator}</span>
                  </div>
                )}
              </div>

              {/* Remark */}
              {product.remark && (
                <div className="mb-8">
                  <h3 className="text-lg font-heading text-primary mb-2">
                    {isZh ? '备注' : 'Notes'}
                  </h3>
                  <p className="text-secondary leading-relaxed bg-card-bg p-4 rounded-lg">
                    {product.remark}
                  </p>
                </div>
              )}

              {/* Customization Banner */}
              <div className="mb-8">
                <div className="bg-accent/10 p-6 rounded-lg">
                  <h3 className="text-lg font-heading text-primary mb-2">
                    {t('products.customizeAvailable')}
                  </h3>
                  <p className="text-secondary">
                    {isZh
                      ? '此产品支持定制服务，联系我们获取更多信息。'
                      : 'Customization available for this product. Contact us for more details.'}
                  </p>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row gap-4">
                <Link
                  href="/contact"
                  className="flex-1 bg-primary text-white px-6 py-4 text-sm font-medium tracking-wider hover:bg-secondary transition-smooth cursor-pointer text-center rounded-full"
                >
                  {t('products.getQuote')}
                </Link>
                <button
                  onClick={handleCustomize}
                  className="flex-1 bg-accent-dark text-white px-6 py-4 text-sm font-medium tracking-wider hover:bg-accent transition-smooth cursor-pointer rounded-full"
                >
                  {t('products.customize')}
                </button>
                <Link
                  href="/download"
                  className="flex-1 inline-flex items-center justify-center gap-2 border-2 border-primary text-primary px-6 py-4 text-sm font-medium tracking-wider hover:bg-primary hover:text-white transition-all duration-300 cursor-pointer rounded-full"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  {isZh ? '下载资料' : 'Downloads'}
                </Link>
                <Link
                  href="/products"
                  className="border border-gray-300 text-gray-500 px-6 py-4 text-sm font-medium tracking-wider hover:border-primary hover:text-primary transition-smooth cursor-pointer text-center rounded-full"
                >
                  {t('products.backToProducts')}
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
                      {relatedProduct.material ? ` · ${relatedProduct.material}` : ''}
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
