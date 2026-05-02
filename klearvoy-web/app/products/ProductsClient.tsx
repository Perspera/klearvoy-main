'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { Product } from '@/lib/sanity-fetch';

export default function ProductsClient({ products }: { products: Product[] }) {
  const { t, i18n } = useTranslation();
  const isZh = i18n.language === 'zh';
  const [activeCategory, setActiveCategory] = useState<string | null>(null);

  const categories = [
    { key: 'wardrobe', label: isZh ? '衣柜五金' : 'Wardrobe Hardware' },
    { key: 'board', label: isZh ? '板材' : 'Board Materials' },
    { key: 'engineering', label: isZh ? '工程解决方案' : 'Engineering Solutions' },
    { key: 'handle', label: isZh ? '拉手旋钮' : 'Handles & Knobs' },
    { key: 'hinge', label: isZh ? '铰链' : 'Hinges' },
    { key: 'slide', label: isZh ? '滑轨' : 'Slides' },
  ];

  // 过滤产品
  const filteredProducts = activeCategory
    ? products.filter(product => product.category === activeCategory)
    : products;

  // 处理定制按钮点击
  const handleCustomize = (e: React.MouseEvent, product: Product) => {
    e.preventDefault();
    e.stopPropagation();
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
      <section className="relative h-[50vh] flex items-center">
        <div className="absolute inset-0">
          <Image
            src="/assets/images/hero/home-banner-bg.png"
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
          <h1 className="text-5xl md:text-6xl font-heading text-white">{t('products.title')}</h1>
        </div>
      </section>

      <section className="py-12 bg-card-bg sticky top-0 z-20 shadow-sm">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="flex flex-wrap justify-center gap-3">
            <button
              onClick={() => setActiveCategory(null)}
              className={`px-8 py-3 text-sm font-medium tracking-wider transition-all duration-300 cursor-pointer rounded-sm ${
                activeCategory === null
                  ? 'bg-primary text-white shadow-lg scale-105'
                  : 'bg-white text-primary border border-gray-300 hover:border-primary hover:bg-gray-50'
              }`}
            >
              {t('products.allProducts')}
            </button>
            {categories.map(category => (
              <button
                key={category.key}
                onClick={() => setActiveCategory(category.key)}
                className={`px-8 py-3 text-sm font-medium tracking-wider transition-all duration-300 cursor-pointer rounded-sm ${
                  activeCategory === category.key
                    ? 'bg-primary text-white shadow-lg scale-105'
                    : 'bg-white text-primary border border-gray-300 hover:border-primary hover:bg-gray-50'
                }`}
              >
                {category.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="py-24 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="text-center mb-16">
            <p className="text-sm tracking-widest text-accent-dark mb-4 uppercase">{t('products.subtitle')}</p>
            <h2 className="text-4xl font-heading text-primary">{t('products.heading')}</h2>
          </div>

          {filteredProducts.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {filteredProducts.map((product, index) => (
                <Link
                  key={product._id}
                  href={`/products/${product.slug.current}`}
                  className="group block"
                >
                  <div className="relative h-80 overflow-hidden mb-6 bg-card-bg rounded-lg transition-all duration-500">
                    {product.imageUrl ? (
                      <Image
                        src={product.imageUrl}
                        alt={isZh ? (product.nameZh || product.name) : product.name}
                        fill
                        className="object-cover group-hover:scale-105 transition-transform duration-700"
                        sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                        quality={85}
                        loading="lazy"
                      />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center bg-gray-200">
                        <span className="text-gray-400 text-sm">No Image</span>
                      </div>
                    )}
                    {product.isCustomizable && (
                      <div className="absolute top-4 right-4">
                        <span className="bg-accent-dark text-white px-3 py-1 text-xs font-medium tracking-wider rounded-sm shadow-lg">
                          {t('products.customizeAvailable')}
                        </span>
                      </div>
                    )}
                  </div>
                  <h3 className="text-xl font-heading text-primary mb-2 group-hover:text-accent-dark transition-colors">
                    {isZh ? (product.nameZh || product.name) : product.name}
                  </h3>
                  <p className="text-secondary leading-relaxed mb-4 line-clamp-2">
                    {isZh ? (product.descriptionZh || product.description) : product.description}
                  </p>
                  <div className="flex gap-3">
                    <span className="flex-1 text-sm text-accent-dark tracking-wider group-hover:text-primary transition-colors">
                      {t('products.viewDetails')} →
                    </span>
                    {product.isCustomizable && (
                      <button
                        onClick={(e) => handleCustomize(e, product)}
                        className="px-4 py-2 text-xs font-medium tracking-wider bg-primary text-white rounded-sm hover:bg-secondary transition-colors cursor-pointer"
                      >
                        {t('products.customize')}
                      </button>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="text-center py-20">
              <p className="text-secondary text-lg mb-4">{t('products.noProducts')}</p>
              <button
                onClick={() => setActiveCategory(null)}
                className="px-6 py-2 text-sm font-medium tracking-wider bg-primary text-white rounded-sm hover:bg-secondary transition-colors cursor-pointer"
              >
                {t('products.viewAll')}
              </button>
            </div>
          )}
        </div>
      </section>

      <section className="py-24 bg-card-bg">
        <div className="max-w-4xl mx-auto px-6 lg:px-8 text-center">
          <h2 className="text-4xl font-heading text-primary mb-6">{t('home.contactCTA.title')}</h2>
          <p className="text-secondary text-lg mb-10 max-w-2xl mx-auto">
            {t('home.contactCTA.subtitle')}
          </p>
          <Link
            href="/contact"
            className="inline-block bg-primary text-white px-10 py-4 text-sm font-medium tracking-wider hover:bg-secondary transition-all duration-300 cursor-pointer hover:shadow-lg"
          >
            {t('home.contactCTA.button')}
          </Link>
        </div>
      </section>
    </div>
  );
}
