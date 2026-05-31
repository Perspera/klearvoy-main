'use client';

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { apiClient } from '@/lib/api';
import EmailCaptureModal from '@/components/EmailCaptureModal';

type ResourceCategory = 'catalog' | 'specsheet' | 'guide' | 'brochure' | 'video';

interface DownloadItem {
  id: string;
  category: ResourceCategory;
  titleKey: string;
  descKey: string;
  fileUrl?: string;
  fileSize?: string;
  fileFormat?: string;
  isVideo?: boolean;
  thumbnail?: string;
}

const resources: DownloadItem[] = [
  {
    id: 'catalog-2026',
    category: 'catalog',
    titleKey: 'download.catalog1.name',
    descKey: 'download.catalog1.desc',
    fileUrl: '/assets/catalogs/new-klearvoy-catalog-2026.pdf',
    fileSize: '3.5 MB',
    fileFormat: 'PDF',
    thumbnail: '/assets/images/products/engineering-solution-scene.png',
  },
  {
    id: 'closet-catalog',
    category: 'catalog',
    titleKey: 'download.catalog2.name',
    descKey: 'download.catalog2.desc',
    fileUrl: '/assets/catalogs/closet-accessories.pdf',
    fileSize: '3.8 MB',
    fileFormat: 'PDF',
    thumbnail: '/assets/images/products/wardrobe-handle-butterfly.png',
  },
  {
    id: 'factory-overview',
    category: 'video',
    titleKey: 'download.videos.factoryOverview',
    descKey: 'download.videos.factoryOverviewDesc',
    isVideo: true,
    thumbnail: '/assets/images/company/production-equipment-reference.png',
  },
  {
    id: 'production-line',
    category: 'video',
    titleKey: 'download.videos.productionLine',
    descKey: 'download.videos.productionLineDesc',
    isVideo: true,
    thumbnail: '/assets/images/hero/home-banner-bg.png',
  },
  {
    id: 'factory-showcase',
    category: 'video',
    titleKey: 'download.videos.factoryShowcase',
    descKey: 'download.videos.factoryShowcaseDesc',
    isVideo: true,
    thumbnail: '/assets/images/team/global-sales-team.png',
  },
];

const categoryIcons: Record<ResourceCategory, React.ReactNode> = {
  catalog: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
    </svg>
  ),
  specsheet: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </svg>
  ),
  guide: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  ),
  brochure: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 6h16M4 12h16M4 18h7" />
    </svg>
  ),
  video: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
    </svg>
  ),
};

const categoryColorMap: Record<ResourceCategory, string> = {
  catalog: 'from-blue-500/10 to-blue-600/5 border-blue-200',
  specsheet: 'from-emerald-500/10 to-emerald-600/5 border-emerald-200',
  guide: 'from-amber-500/10 to-amber-600/5 border-amber-200',
  brochure: 'from-violet-500/10 to-violet-600/5 border-violet-200',
  video: 'from-rose-500/10 to-rose-600/5 border-rose-200',
};

const videoFiles: Record<string, string> = {
  'factory-overview': '/assets/videos/factory-overview.mp4',
  'production-line': '/assets/videos/factory-production-line.mp4',
  'factory-showcase': '/assets/videos/factory-showcase-20260422.mp4',
};

export default function DownloadPage() {
  const { t, i18n } = useTranslation();
  const isZh = i18n.language === 'zh';
  const [activeCategory, setActiveCategory] = useState<ResourceCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [previewVideo, setPreviewVideo] = useState<string | null>(null);

  // Email capture modal
  const [emailCapture, setEmailCapture] = useState<{ name: string; url: string } | null>(null);

  // Product linkage - fetch series from API
  const [productSeries, setProductSeries] = useState<{ id: number; name: string }[]>([]);
  const [productCount, setProductCount] = useState(0);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [seriesRes, productsRes] = await Promise.all([
          apiClient.getSeries(),
          apiClient.getProducts(0, 1),
        ]);
        if (seriesRes.success && seriesRes.data) {
          setProductSeries(seriesRes.data as unknown as { id: number; name: string }[]);
        }
        if (productsRes.success && productsRes.data) {
          const pageData = productsRes.data as { totalElements?: number };
          setProductCount(pageData.totalElements || 0);
        }
      } catch {
        // 静默处理，产品链接非核心功能
      }
    };
    fetchData();
  }, []);

  const handleDownload = useCallback((item: DownloadItem) => {
    if (item.isVideo || !item.fileUrl) return;
    // PDF 下载时显示留资弹窗
    setEmailCapture({ name: t(item.titleKey), url: item.fileUrl });
  }, [t]);

  const filters: { key: ResourceCategory | 'all'; label: string; icon?: React.ReactNode }[] = [
    { key: 'all', label: t('download.categories.all') },
    { key: 'catalog', label: t('download.categories.catalog'), icon: categoryIcons.catalog },
    { key: 'specsheet', label: t('download.categories.specsheet'), icon: categoryIcons.specsheet },
    { key: 'guide', label: t('download.categories.guide'), icon: categoryIcons.guide },
    { key: 'brochure', label: t('download.categories.brochure'), icon: categoryIcons.brochure },
    { key: 'video', label: t('download.categories.video'), icon: categoryIcons.video },
  ];

  const filteredResources = useMemo(() => {
    let result = resources;
    if (activeCategory !== 'all') {
      result = result.filter((r) => r.category === activeCategory);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter((r) => {
        const title = t(r.titleKey).toLowerCase();
        const desc = t(r.descKey).toLowerCase();
        return title.includes(q) || desc.includes(q);
      });
    }
    return result;
  }, [activeCategory, searchQuery, t]);

  const getCategoryCount = (key: ResourceCategory | 'all') => {
    if (key === 'all') return resources.length;
    return resources.filter((r) => r.category === key).length;
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Hero Banner */}
      <section className="relative h-[45vh] flex items-center">
        <div className="absolute inset-0">
          <Image
            src="/assets/images/hero/home-banner-bg.png"
            alt={t('download.title')}
            fill
            className="object-cover"
            priority
            sizes="100vw"
            quality={90}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/50 to-black/30" />
        </div>
        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 w-full">
          <h1 className="text-5xl md:text-6xl font-heading font-bold text-white mb-4">
            {t('download.title')}
          </h1>
          <p className="text-lg text-gray-200 max-w-xl">
            {t('download.subtitle')}
          </p>
        </div>
      </section>

      {/* Filter & Search */}
      <section className="py-10 bg-card-bg sticky top-20 z-20 shadow-sm">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
            {/* 分类筛选 */}
            <div className="flex flex-wrap justify-center gap-2">
              {filters.map((f) => (
                <button
                  key={f.key}
                  onClick={() => setActiveCategory(f.key)}
                  className={`inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-medium tracking-wider transition-all duration-300 cursor-pointer rounded-full ${
                    activeCategory === f.key
                      ? 'bg-primary text-white shadow-lg scale-105'
                      : 'bg-white text-primary border border-gray-300 hover:border-primary hover:bg-gray-50'
                  }`}
                >
                  {f.icon}
                  <span>{f.label}</span>
                  <span
                    className={`ml-1 text-xs ${
                      activeCategory === f.key ? 'text-white/70' : 'text-gray-400'
                    }`}
                  >
                    ({getCategoryCount(f.key)})
                  </span>
                </button>
              ))}
            </div>

            {/* 搜索框 */}
            <div className="relative w-full md:w-64">
              <svg
                className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('download.searchPlaceholder')}
                className="w-full pl-10 pr-4 py-2.5 bg-white border border-gray-200 rounded-full text-sm focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Resource Grid */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          {filteredResources.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {filteredResources.map((item) => (
                <div
                  key={item.id}
                  className={`group bg-gradient-to-br ${categoryColorMap[item.category]} rounded-2xl overflow-hidden shadow-sm hover:shadow-xl transition-all duration-500 hover:-translate-y-2 border`}
                >
                  {/* 缩略图 */}
                  {item.thumbnail && (
                    <div className="relative h-52 overflow-hidden bg-gray-100">
                      <Image
                        src={item.thumbnail}
                        alt={t(item.titleKey)}
                        fill
                        className="object-cover group-hover:scale-110 transition-transform duration-700"
                        sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                        quality={85}
                        loading="lazy"
                      />
                      {item.isVideo && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                          <div className="w-14 h-14 bg-white/90 backdrop-blur-sm rounded-full flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                            <svg className="w-6 h-6 text-primary ml-1" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" />
                            </svg>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* 内容 */}
                  <div className="p-6">
                    <div className="flex items-center gap-2 mb-3">
                      <span className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-full bg-white/80 text-primary">
                        {categoryIcons[item.category]}
                        {t(`download.categories.${item.category}`)}
                      </span>
                      {item.fileFormat && (
                        <span className="text-xs text-gray-400">{item.fileFormat}</span>
                      )}
                      {item.fileSize && (
                        <span className="text-xs text-gray-400">{item.fileSize}</span>
                      )}
                    </div>

                    <h3 className="text-lg font-heading font-semibold text-primary mb-2 group-hover:text-accent-dark transition-colors">
                      {t(item.titleKey)}
                    </h3>
                    <p className="text-secondary text-sm leading-relaxed mb-5 line-clamp-2">
                      {t(item.descKey)}
                    </p>

                    <div className="flex gap-3">
                      {item.isVideo ? (
                        <button
                          onClick={() => setPreviewVideo(videoFiles[item.id])}
                          className="flex-1 inline-flex items-center justify-center gap-2 bg-primary text-white py-2.5 text-sm font-medium tracking-wider hover:bg-secondary transition-all duration-300 cursor-pointer rounded-full"
                        >
                          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" />
                          </svg>
                          {t('download.preview')}
                        </button>
                      ) : (
                        <button
                          onClick={() => handleDownload(item)}
                          className="flex-1 inline-flex items-center justify-center gap-2 bg-primary text-white py-2.5 text-sm font-medium tracking-wider hover:bg-secondary transition-all duration-300 cursor-pointer rounded-full"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                          </svg>
                          {t('download.download')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-20">
              <svg className="w-16 h-16 text-gray-300 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" />
              </svg>
              <h3 className="text-lg font-medium text-gray-700 mb-2">{t('download.noResults')}</h3>
              <button
                onClick={() => { setActiveCategory('all'); setSearchQuery(''); }}
                className="text-accent-dark font-medium hover:underline cursor-pointer"
              >
                {isZh ? '查看全部资料' : 'View all resources'}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Product Quick Links */}
      {productSeries.length > 0 && (
        <section className="py-16 bg-white border-t border-gray-100">
          <div className="max-w-7xl mx-auto px-6 lg:px-8">
            <div className="text-center mb-10">
              <p className="text-sm tracking-widest text-accent-dark mb-2 uppercase">
                {isZh ? '产品资料' : 'Product Resources'}
              </p>
              <h2 className="text-3xl font-heading font-bold text-primary">
                {isZh
                  ? `浏览 ${productCount} 款产品详情与下载`
                  : `Browse ${productCount} Product Details & Downloads`}
              </h2>
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              <Link
                href="/products"
                className="inline-flex items-center gap-2 bg-primary text-white px-6 py-3 text-sm font-medium tracking-wider hover:bg-secondary transition-all duration-300 cursor-pointer rounded-full"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                </svg>
                {isZh ? '查看全部产品' : 'View All Products'}
              </Link>
              {productSeries.map((series) => (
                <Link
                  key={series.id}
                  href={`/products`}
                  className="inline-flex items-center gap-2 bg-white border border-gray-200 text-primary px-5 py-3 text-sm font-medium tracking-wider hover:border-primary hover:bg-gray-50 transition-all duration-300 cursor-pointer rounded-full"
                >
                  {series.name}
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* CTA */}
      <section className="py-20 bg-gradient-to-b from-gray-50 to-white">
        <div className="max-w-4xl mx-auto px-6 lg:px-8 text-center">
          <h3 className="text-2xl font-heading font-bold text-primary mb-3">
            {t('download.contactForMore')}
          </h3>
          <p className="text-secondary mb-8">
            {isZh
              ? '告诉我们您需要的资料类型，我们将尽快为您准备。'
              : 'Tell us what materials you need, and we will prepare them for you.'}
          </p>
          <Link
            href="/contact?subject=定制资料请求"
            className="inline-flex items-center bg-primary text-white px-10 py-4 text-sm font-semibold tracking-wider hover:bg-secondary transition-all duration-300 cursor-pointer rounded-full hover:shadow-lg hover:shadow-primary/25 group"
          >
            {t('download.requestCustom')}
            <svg className="ml-2 w-4 h-4 group-hover:translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" />
            </svg>
          </Link>
        </div>
      </section>

      {/* Email Capture Modal */}
      <EmailCaptureModal
        isOpen={emailCapture !== null}
        resourceName={emailCapture?.name || ''}
        downloadUrl={emailCapture?.url || ''}
        onClose={() => setEmailCapture(null)}
      />

      {/* Video Preview Modal */}
      {previewVideo && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Video preview"
          onClick={() => setPreviewVideo(null)}
        >
          <div className="relative max-w-4xl w-full bg-black rounded-2xl overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setPreviewVideo(null)}
              className="absolute top-4 right-4 w-10 h-10 bg-black/50 backdrop-blur-sm rounded-full flex items-center justify-center text-white hover:bg-black/70 transition-colors cursor-pointer z-10"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
            <video src={previewVideo} controls autoPlay className="w-full max-h-[80vh]" />
          </div>
        </div>
      )}
    </div>
  );
}
