'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ProductResponse } from '@/lib/api';

export default function ProductsClient({
  products: initialProducts,
  fetchError: initialError,
}: {
  products: ProductResponse[];
  fetchError?: string;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const isZh = i18n.language === 'zh';
  const [activeSeries, setActiveSeries] = useState<string | null>(null);

  // 从数据中动态提取系列列表（去重排序）
  const seriesNames = Array.from(
    new Set(initialProducts.map((p) => p.seriesName).filter(Boolean))
  ).sort();

  const filteredProducts = activeSeries
    ? initialProducts.filter((p) => p.seriesName === activeSeries)
    : initialProducts;

  const handleCustomize = (e: React.MouseEvent, product: ProductResponse) => {
    e.preventDefault();
    e.stopPropagation();
    const productName = isZh ? product.nameCn : product.nameEn;
    const subject = `${isZh ? '定制' : 'Customize'} - ${productName}`;
    const message = isZh
      ? `我想定制产品：${productName}\n编码：${product.companyCode}\n\n请告诉我更多细节...`
      : `I'd like to customize: ${productName}\nCode: ${product.companyCode}\n\nPlease tell me more details...`;
    const url = `/contact?subject=${encodeURIComponent(subject)}&message=${encodeURIComponent(message)}`;
    router.push(url);
  };

  const getProductName = (product: ProductResponse) =>
    isZh ? product.nameCn : product.nameEn;

  const getProductDescription = (product: ProductResponse) => {
    const parts: string[] = [];
    if (product.materialName || product.material) parts.push(product.materialName || product.material);
    if (product.subtype) parts.push(product.subtype);
    if (product.remark) parts.push(product.remark);
    return parts.length > 0
      ? parts.join(' · ')
      : isZh
        ? '高品质五金产品'
        : 'Premium hardware product';
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Hero Banner */}
      <section className="relative h-[50vh] flex items-center">
        <div className="absolute inset-0">
          <Image
            src="/assets/images/products/engineering-solution-scene.png"
            alt={t('products.title')}
            fill
            className="object-cover"
            priority
            sizes="100vw"
            quality={85}
          />
          <div className="absolute inset-0 bg-black/50"></div>
        </div>
        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 w-full">
          <h1 className="text-5xl md:text-6xl font-heading text-white">
            {t('products.title')}
          </h1>
        </div>
      </section>

      {/* Series Filter Bar */}
      {seriesNames.length > 0 && (
        <section className="py-12 bg-card-bg sticky top-20 z-20 shadow-sm">
          <div className="max-w-7xl mx-auto px-6 lg:px-8">
            <div className="flex flex-wrap justify-center gap-3">
              <button
                onClick={() => setActiveSeries(null)}
                className={`px-8 py-3 text-sm font-medium tracking-wider transition-all duration-300 cursor-pointer rounded-full ${
                  activeSeries === null
                    ? 'bg-primary text-white shadow-lg scale-105'
                    : 'bg-white text-primary border border-gray-300 hover:border-primary hover:bg-gray-50'
                }`}
              >
                {t('products.allProducts')}
              </button>
              {seriesNames.map((series) => (
                <button
                  key={series}
                  onClick={() => setActiveSeries(series)}
                  className={`px-8 py-3 text-sm font-medium tracking-wider transition-all duration-300 cursor-pointer rounded-full ${
                    activeSeries === series
                      ? 'bg-primary text-white shadow-lg scale-105'
                      : 'bg-white text-primary border border-gray-300 hover:border-primary hover:bg-gray-50'
                  }`}
                >
                  {series}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Product Grid */}
      <section className="py-24 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="text-center mb-16">
            <p className="text-sm tracking-widest text-accent-dark mb-4 uppercase">
              {t('products.subtitle')}
            </p>
            <h2 className="text-4xl font-heading text-primary">
              {t('products.heading')}
            </h2>
          </div>

          {/* Error State */}
          {initialError && initialProducts.length === 0 && (
            <div className="text-center py-20">
              <svg
                className="w-16 h-16 text-gray-300 mx-auto mb-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z"
                />
              </svg>
              <h3 className="text-lg font-medium text-gray-700 mb-2">
                {isZh ? '暂时无法加载产品数据' : 'Unable to load products'}
              </h3>
              <p className="text-gray-500 mb-6">
                {isZh
                  ? '请稍后刷新页面重试，或直接联系我们了解更多产品信息。'
                  : 'Please refresh the page or contact us for product information.'}
              </p>
              <Link
                href="/contact"
                className="inline-block bg-primary text-white px-8 py-3 text-sm font-medium tracking-wider hover:bg-secondary transition-colors rounded-full"
              >
                {t('home.contactCTA.button')}
              </Link>
            </div>
          )}

          {/* Empty State (no products in database) */}
          {!initialError && filteredProducts.length === 0 && (
            <div className="text-center py-20">
              <svg
                className="w-16 h-16 text-gray-300 mx-auto mb-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"
                />
              </svg>
              <h3 className="text-lg font-medium text-gray-700 mb-2">
                {isZh ? '暂无产品' : 'No Products Yet'}
              </h3>
              <p className="text-gray-500 mb-6">
                {isZh
                  ? '产品信息正在更新中，请稍后再来查看。'
                  : 'Products are being updated. Please check back soon.'}
              </p>
              <Link
                href="/contact"
                className="inline-block bg-primary text-white px-8 py-3 text-sm font-medium tracking-wider hover:bg-secondary transition-colors rounded-full"
              >
                {t('home.contactCTA.button')}
              </Link>
            </div>
          )}

          {/* Product Grid */}
          {filteredProducts.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {filteredProducts.map((product) => (
                <Link
                  key={product.id}
                  href={`/products/${product.id}`}
                  className="group block bg-white rounded-2xl overflow-hidden shadow-sm hover:shadow-lg transition-shadow duration-300 border border-gray-100"
                >
                  <div className="relative h-72 overflow-hidden bg-card-bg">
                    {(() => {
                      const cardImages = product.images && product.images.length > 0
                        ? product.images
                        : (product.imagePath ? [product.imagePath] : []);
                      return cardImages.length > 0 ? (
                        <>
                          <Image
                            src={cardImages[0]}
                            alt={getProductName(product)}
                            fill
                            className="object-cover group-hover:scale-105 transition-transform duration-500"
                            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                            quality={85}
                            loading="lazy"
                            unoptimized={cardImages[0].startsWith('http')}
                          />
                          {cardImages.length > 1 && (
                            <span className="absolute bottom-3 right-3 bg-black/60 text-white text-xs px-2 py-0.5 rounded-full backdrop-blur-sm">
                              +{cardImages.length - 1}
                            </span>
                          )}
                        </>
                      ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gray-100">
                        <svg
                          className="w-16 h-16 text-gray-300"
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
                    );})()}
                    {product.status && product.status !== '正常' && (
                      <div className="absolute top-4 right-4">
                        <span className="bg-accent-dark text-white px-3 py-1 text-xs font-medium tracking-wider rounded-full shadow-lg">
                          {product.status}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="p-5">
                    <h3 className="text-lg font-heading font-semibold text-primary mb-2 line-clamp-2">
                      {getProductName(product)}
                    </h3>

                    {/* Series & Material Info */}
                    <div className="flex items-center gap-2 mb-3">
                      {product.seriesName && (
                        <span className="text-xs font-medium text-accent-dark bg-accent/10 px-2 py-0.5 rounded">
                          {product.seriesName}
                        </span>
                      )}
                      {(product.materialName || product.material) && (
                        <span className="text-xs text-gray-500">
                          {product.materialName || product.material}
                        </span>
                      )}
                    </div>

                    <p className="text-secondary leading-relaxed mb-5 line-clamp-2 text-sm">
                      {getProductDescription(product)}
                    </p>

                    <div className="flex items-center gap-3">
                      <span className="flex-1 inline-flex items-center justify-center gap-1 border border-primary text-primary text-sm font-medium tracking-wider py-2.5 group-hover:bg-primary group-hover:text-white transition-all duration-300 rounded-full">
                        {t('products.viewDetails')}
                      </span>
                      <button
                        onClick={(e) => handleCustomize(e, product)}
                        className="px-4 py-2.5 text-xs font-medium tracking-wider bg-primary text-white rounded-full hover:bg-secondary transition-colors cursor-pointer"
                      >
                        {t('products.customize')}
                      </button>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-24 bg-card-bg">
        <div className="max-w-4xl mx-auto px-6 lg:px-8 text-center">
          <h2 className="text-4xl font-heading text-primary mb-6">
            {t('home.contactCTA.title')}
          </h2>
          <p className="text-secondary text-lg mb-10 max-w-2xl mx-auto">
            {t('home.contactCTA.subtitle')}
          </p>
          <Link
            href="/contact"
            className="inline-block bg-primary text-white px-10 py-4 text-sm font-medium tracking-wider hover:bg-secondary transition-all duration-300 cursor-pointer rounded-full hover:shadow-lg"
          >
            {t('home.contactCTA.button')}
          </Link>
        </div>
      </section>
    </div>
  );
}
