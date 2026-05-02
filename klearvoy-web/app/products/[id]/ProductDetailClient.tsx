'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import type { Product } from '@/lib/sanity-fetch';

export default function ProductDetailClient({ product, relatedProducts }: { product: Product; relatedProducts: Product[] }) {
  const { t, i18n } = useTranslation();
  const isZh = i18n.language === 'zh';

  const categoryNames: Record<string, { en: string; zh: string }> = {
    wardrobe: { en: 'Wardrobe Hardware', zh: '衣柜五金' },
    board: { en: 'Board Materials', zh: '板材' },
    engineering: { en: 'Engineering Solutions', zh: '工程解决方案' },
    handle: { en: 'Handles & Knobs', zh: '拉手旋钮' },
    hinge: { en: 'Hinges', zh: '铰链' },
    slide: { en: 'Slides', zh: '滑轨' },
  };

  const categoryName = categoryNames[product.category] || { en: product.category, zh: product.category };

  // 处理定制按钮点击
  const handleCustomize = () => {
    const productName = isZh ? (product.nameZh || product.name) : product.name;
    const subject = `${isZh ? '定制' : 'Customize'} - ${productName}`;
    const message = isZh
      ? `我想定制产品：${productName}\n\n请告诉我更多细节...`
      : `I'd like to customize: ${productName}\n\nPlease tell me more details...`;
    const url = `/contact?subject=${encodeURIComponent(subject)}&message=${encodeURIComponent(message)}`;
    window.location.href = url;
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Hero Banner */}
      <section className="relative h-[50vh] flex items-center">
        <div className="absolute inset-0">
          {product.imageUrl ? (
            <Image
              src={product.imageUrl}
              alt={isZh ? (product.nameZh || product.name) : product.name}
              fill
              className="object-cover"
              priority
            />
          ) : (
            <div className="absolute inset-0 bg-gray-400" />
          )}
          <div className="absolute inset-0 bg-black/50"></div>
        </div>
        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 w-full">
          <h1 className="text-5xl md:text-6xl font-heading text-white">
            {isZh ? (product.nameZh || product.name) : product.name}
          </h1>
          <p className="text-white/80 mt-4 text-lg">
            {isZh ? categoryName.zh : categoryName.en}
          </p>
        </div>
      </section>

      {/* Product Details */}
      <section className="py-24 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16">
            {/* Product Image */}
            <div className="relative h-[500px] bg-card-bg">
              {product.imageUrl ? (
                <Image
                  src={product.imageUrl}
                  alt={isZh ? (product.nameZh || product.name) : product.name}
                  fill
                  className="object-cover"
                />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center bg-gray-200">
                  <span className="text-gray-400">No Image</span>
                </div>
              )}
            </div>

            {/* Product Info */}
            <div>
              <h2 className="text-3xl font-heading text-primary mb-6">
                {isZh ? (product.nameZh || product.name) : product.name}
              </h2>
              <p className="text-secondary leading-relaxed mb-8">
                {isZh ? (product.descriptionZh || product.description) : product.description}
              </p>
              
              {product.price && (
                <div className="mb-8">
                  <h3 className="text-lg font-heading text-primary mb-2">{t('products.price')}</h3>
                  <p className="text-xl font-medium text-accent-dark">{product.price}</p>
                </div>
              )}

              {/* Features */}
              <div className="mb-8">
                <h3 className="text-lg font-heading text-primary mb-4">{t('products.features')}</h3>
                <ul className="space-y-2">
                  {(isZh ? (product.featuresZh || product.features || []) : product.features || []).map((feature: string, index: number) => (
                    <li key={index} className="flex items-center gap-3">
                      <span className="text-accent-dark font-medium">•</span>
                      <span className="text-secondary">{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Technical Specs */}
              {product.technicalSpecs && (
                <div className="mb-8">
                  <h3 className="text-lg font-heading text-primary mb-4">{t('products.technicalSpecs')}</h3>
                  <div className="space-y-2">
                    {product.technicalSpecs.material && (
                      <div className="flex justify-between">
                        <span className="text-secondary font-medium">{t('products.material')}:</span>
                        <span className="text-primary">{product.technicalSpecs.material}</span>
                      </div>
                    )}
                    {product.technicalSpecs.finish && (
                      <div className="flex justify-between">
                        <span className="text-secondary font-medium">{t('products.finish')}:</span>
                        <span className="text-primary">{product.technicalSpecs.finish}</span>
                      </div>
                    )}
                    {product.technicalSpecs.weightCapacity && (
                      <div className="flex justify-between">
                        <span className="text-secondary font-medium">{t('products.weightCapacity')}:</span>
                        <span className="text-primary">{product.technicalSpecs.weightCapacity}</span>
                      </div>
                    )}
                    {product.technicalSpecs.warranty && (
                      <div className="flex justify-between">
                        <span className="text-secondary font-medium">{t('products.warranty')}:</span>
                        <span className="text-primary">{product.technicalSpecs.warranty}</span>
                      </div>
                    )}
                    {product.technicalSpecs.dimensions && (
                      <div className="flex justify-between">
                        <span className="text-secondary font-medium">{t('products.dimensions')}:</span>
                        <span className="text-primary">{product.technicalSpecs.dimensions}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Customization */}
              {product.isCustomizable && (
                <div className="mb-8">
                  <div className="bg-accent/10 p-6 rounded">
                    <h3 className="text-lg font-heading text-primary mb-2">{t('products.customizeAvailable')}</h3>
                    <p className="text-secondary">{isZh ? '此产品支持定制服务' : 'Customization available for this product'}</p>
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row gap-4">
                <Link
                  href="/contact"
                  className="bg-primary text-white px-8 py-4 text-sm font-medium tracking-wider hover:bg-secondary transition-smooth cursor-pointer text-center"
                >
                  {t('products.getQuote')}
                </Link>
                {product.isCustomizable && (
                  <button
                    onClick={handleCustomize}
                    className="bg-accent-dark text-white px-8 py-4 text-sm font-medium tracking-wider hover:bg-accent transition-smooth cursor-pointer"
                  >
                    {t('products.customize')}
                  </button>
                )}
                <Link
                  href="/products"
                  className="border border-primary text-primary px-8 py-4 text-sm font-medium tracking-wider hover:bg-primary hover:text-white transition-smooth cursor-pointer text-center"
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
            <h2 className="text-3xl font-heading text-primary mb-12 text-center">{t('products.relatedProducts')}</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {relatedProducts.map((relatedProduct: Product) => (
                <Link
                  key={relatedProduct._id}
                  href={`/products/${relatedProduct.slug.current}`}
                  className="group block"
                >
                  <div className="relative h-64 overflow-hidden mb-4 bg-white">
                    {relatedProduct.imageUrl ? (
                      <Image
                        src={relatedProduct.imageUrl}
                        alt={isZh ? (relatedProduct.nameZh || relatedProduct.name) : relatedProduct.name}
                        fill
                        className="object-cover group-hover:scale-105 transition-smooth duration-500"
                      />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center bg-gray-200">
                        <span className="text-gray-400 text-sm">No Image</span>
                      </div>
                    )}
                    {relatedProduct.isCustomizable && (
                      <div className="absolute top-3 right-3">
                        <span className="bg-accent-dark text-white px-2 py-1 text-xs font-medium tracking-wider rounded">
                          {t('products.customizeAvailable')}
                        </span>
                      </div>
                    )}
                  </div>
                  <h3 className="text-xl font-heading text-primary mb-2 group-hover:text-accent-dark transition-colors">
                    {isZh ? (relatedProduct.nameZh || relatedProduct.name) : relatedProduct.name}
                  </h3>
                  <p className="text-secondary line-clamp-2">
                    {isZh ? (relatedProduct.descriptionZh || relatedProduct.description) : relatedProduct.description}
                  </p>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
