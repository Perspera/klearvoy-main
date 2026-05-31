'use client';

import React, { useState, useMemo } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';

type NewsCategory = 'product' | 'exhibition' | 'company' | 'industry';

interface NewsArticle {
  id: string;
  date: string;
  category: NewsCategory;
  featured: boolean;
  image: string;
}

const newsArticles: NewsArticle[] = [
  {
    id: 'new-product-line-2026',
    date: '2026-05-15',
    category: 'product',
    featured: true,
    image: '/assets/images/products/wardrobe-handle-butterfly.png',
  },
  {
    id: 'canton-fair-2026',
    date: '2026-04-20',
    category: 'exhibition',
    featured: true,
    image: '/assets/images/team/global-sales-team.png',
  },
  {
    id: 'factory-expansion',
    date: '2026-03-10',
    category: 'company',
    featured: false,
    image: '/assets/images/company/production-equipment-reference.png',
  },
  {
    id: 'smart-hardware-trend',
    date: '2026-02-25',
    category: 'industry',
    featured: false,
    image: '/assets/images/products/engineering-solution-scene.png',
  },
  {
    id: 'sustainability-initiative',
    date: '2026-01-18',
    category: 'company',
    featured: false,
    image: '/assets/images/products/premium-board-materials.png',
  },
  {
    id: 'european-market-entry',
    date: '2025-12-05',
    category: 'company',
    featured: false,
    image: '/assets/images/team/global-sales-team.png',
  },
  {
    id: 'hotel-partnership',
    date: '2025-11-20',
    category: 'product',
    featured: false,
    image: '/assets/images/products/wardrobe-handle-butterfly.png',
  },
  {
    id: 'design-award-2025',
    date: '2025-10-08',
    category: 'company',
    featured: false,
    image: '/assets/images/products/engineering-solution-scene.png',
  },
];

const categoryLabels: Record<NewsCategory, { en: string; zh: string }> = {
  product: { en: 'Product', zh: '产品发布' },
  exhibition: { en: 'Exhibition', zh: '展会动态' },
  company: { en: 'Company', zh: '公司新闻' },
  industry: { en: 'Industry', zh: '行业洞察' },
};

const categoryBadgeColors: Record<NewsCategory, string> = {
  product: 'bg-blue-100 text-blue-700',
  exhibition: 'bg-amber-100 text-amber-700',
  company: 'bg-emerald-100 text-emerald-700',
  industry: 'bg-violet-100 text-violet-700',
};

export default function NewsPage() {
  const { t, i18n } = useTranslation();
  const isZh = i18n.language === 'zh';
  const [activeCategory, setActiveCategory] = useState<NewsCategory | null>(null);
  const [selectedArticle, setSelectedArticle] = useState<NewsArticle | null>(null);
  const [visibleCount, setVisibleCount] = useState(6);

  const filteredArticles = useMemo(() => {
    let articles = newsArticles;
    if (activeCategory) {
      articles = articles.filter((a) => a.category === activeCategory);
    }
    return articles.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
  }, [activeCategory]);

  const visibleArticles = filteredArticles.slice(0, visibleCount);
  const hasMore = visibleCount < filteredArticles.length;
  const featuredArticle = newsArticles.find((a) => a.featured);

  const getArticleTitle = (id: string) => t(`news.${id}.title`);
  const getArticleDesc = (id: string) => t(`news.${id}.description`);
  const getArticleContent = (id: string) => t(`news.${id}.content`);

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString(isZh ? 'zh-CN' : 'en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  const categories: { key: NewsCategory | null; label: string }[] = [
    { key: null, label: isZh ? '全部' : 'All' },
    { key: 'product', label: isZh ? '产品发布' : 'Product' },
    { key: 'exhibition', label: isZh ? '展会动态' : 'Exhibition' },
    { key: 'company', label: isZh ? '公司新闻' : 'Company' },
    { key: 'industry', label: isZh ? '行业洞察' : 'Industry' },
  ];

  return (
    <div className="min-h-screen bg-background">
      {/* Hero Banner */}
      <section className="relative h-[50vh] flex items-center">
        <div className="absolute inset-0">
          <Image
            src="/assets/images/company/production-equipment-reference.png"
            alt={isZh ? '新闻动态' : 'News'}
            fill
            className="object-cover"
            priority
            sizes="100vw"
            quality={90}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/50 to-black/30" />
        </div>
        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 w-full">
          <div className="inline-flex items-center gap-2 bg-white/10 backdrop-blur-sm border border-white/20 rounded-full px-4 py-2 mb-6">
            <span className="w-2 h-2 bg-accent rounded-full animate-pulse" />
            <span className="text-sm text-white/90 tracking-wider">
              {isZh ? '最新资讯' : 'Latest Updates'}
            </span>
          </div>
          <h1 className="text-5xl md:text-6xl lg:text-7xl font-heading font-bold text-white mb-4">
            {isZh ? '新闻动态' : 'News & Insights'}
          </h1>
          <p className="text-lg text-gray-200 max-w-xl">
            {isZh
              ? '了解 Klearvoy 最新产品发布、展会活动与行业趋势'
              : 'Stay informed about product launches, exhibitions, and industry trends'}
          </p>
        </div>
      </section>

      {/* Featured Article */}
      {featuredArticle && (
        <section className="py-16 bg-white">
          <div className="max-w-7xl mx-auto px-6 lg:px-8">
            <div
              className="relative rounded-2xl overflow-hidden shadow-xl cursor-pointer group"
              onClick={() => setSelectedArticle(featuredArticle)}
            >
              <div className="grid grid-cols-1 lg:grid-cols-2">
                <div className="relative h-72 lg:h-96">
                  <Image
                    src={featuredArticle.image}
                    alt={getArticleTitle(featuredArticle.id)}
                    fill
                    className="object-cover group-hover:scale-105 transition-transform duration-700"
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    loading="lazy"
                  />
                  <div className="absolute top-4 left-4">
                    <span className="bg-accent text-white px-3 py-1 text-xs font-semibold tracking-wider rounded-full">
                      {isZh ? '精选' : 'Featured'}
                    </span>
                  </div>
                </div>
                <div className="p-8 lg:p-12 flex flex-col justify-center bg-gradient-to-br from-gray-50 to-white">
                  <div className="flex items-center gap-3 mb-3">
                    <span
                      className={`inline-block px-2.5 py-1 text-xs font-semibold rounded-full ${
                        categoryBadgeColors[featuredArticle.category]
                      }`}
                    >
                      {isZh
                        ? categoryLabels[featuredArticle.category].zh
                        : categoryLabels[featuredArticle.category].en}
                    </span>
                    <span className="text-sm text-gray-400">
                      {formatDate(featuredArticle.date)}
                    </span>
                  </div>
                  <h2 className="text-2xl md:text-3xl font-heading font-bold text-primary mb-4 group-hover:text-accent-dark transition-colors">
                    {getArticleTitle(featuredArticle.id)}
                  </h2>
                  <p className="text-secondary leading-relaxed mb-6">
                    {getArticleDesc(featuredArticle.id)}
                  </p>
                  <span className="inline-flex items-center text-sm font-medium text-accent-dark group/btn">
                    {isZh ? '阅读全文' : 'Read Full Article'}
                    <svg
                      className="ml-2 w-4 h-4 group-hover/btn:translate-x-1 transition-transform"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M17 8l4 4m0 0l-4 4m4-4H3"
                      />
                    </svg>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Filter Bar */}
      <section className="py-10 bg-card-bg sticky top-20 z-20 shadow-sm">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="flex flex-wrap justify-center gap-3">
            {categories.map((cat) => (
              <button
                key={String(cat.key)}
                onClick={() => {
                  setActiveCategory(cat.key);
                  setVisibleCount(6);
                }}
                className={`px-6 py-2.5 text-sm font-medium tracking-wider transition-all duration-300 cursor-pointer rounded-full ${
                  activeCategory === cat.key
                    ? 'bg-primary text-white shadow-lg scale-105'
                    : 'bg-white text-primary border border-gray-300 hover:border-primary hover:bg-gray-50'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* News Grid */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          {visibleArticles.length > 0 ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                {visibleArticles.map((article, index) => (
                  <div
                    key={article.id}
                    className="group cursor-pointer bg-white rounded-2xl overflow-hidden shadow-sm hover:shadow-xl transition-all duration-500 hover:-translate-y-2 border border-gray-100"
                    onClick={() => setSelectedArticle(article)}
                  >
                    <div className="relative h-56 overflow-hidden">
                      <Image
                        src={article.image}
                        alt={getArticleTitle(article.id)}
                        fill
                        className="object-cover group-hover:scale-110 transition-transform duration-700"
                        sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                        quality={85}
                        loading={index >= 1 ? 'lazy' : undefined}
                      />
                      <div className="absolute top-4 left-4 flex gap-2">
                        <span
                          className={`inline-block px-2.5 py-1 text-xs font-semibold rounded-full ${
                            categoryBadgeColors[article.category]
                          }`}
                        >
                          {isZh
                            ? categoryLabels[article.category].zh
                            : categoryLabels[article.category].en}
                        </span>
                      </div>
                    </div>
                    <div className="p-6">
                      <p className="text-sm text-gray-400 mb-3">
                        {formatDate(article.date)}
                      </p>
                      <h3 className="text-lg font-heading font-semibold text-primary mb-3 group-hover:text-accent-dark transition-colors line-clamp-2">
                        {getArticleTitle(article.id)}
                      </h3>
                      <p className="text-secondary text-sm leading-relaxed mb-4 line-clamp-3">
                        {getArticleDesc(article.id)}
                      </p>
                      <span className="inline-flex items-center text-sm font-medium text-accent-dark group/btn">
                        {isZh ? '阅读更多' : 'Read More'}
                        <svg
                          className="ml-2 w-4 h-4 group-hover/btn:translate-x-1 transition-transform"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M17 8l4 4m0 0l-4 4m4-4H3"
                          />
                        </svg>
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Load More */}
              {hasMore && (
                <div className="text-center mt-12">
                  <button
                    onClick={() => setVisibleCount((c) => c + 6)}
                    className="inline-flex items-center bg-primary text-white px-10 py-4 text-sm font-semibold tracking-wider hover:bg-secondary transition-all duration-300 cursor-pointer rounded-full hover:shadow-lg hover:shadow-primary/25 group"
                  >
                    {isZh ? '加载更多' : 'Load More'}
                    <svg
                      className="ml-2 w-4 h-4 group-hover:translate-y-0.5 transition-transform"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M19 14l-7 7m0 0l-7-7m7 7V3"
                      />
                    </svg>
                  </button>
                </div>
              )}
            </>
          ) : (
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
                  d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z"
                />
              </svg>
              <h3 className="text-lg font-medium text-gray-700 mb-2">
                {isZh ? '该分类暂无新闻' : 'No news in this category'}
              </h3>
              <button
                onClick={() => {
                  setActiveCategory(null);
                  setVisibleCount(6);
                }}
                className="text-accent-dark font-medium hover:underline cursor-pointer"
              >
                {isZh ? '查看全部新闻' : 'View all news'}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* CTA */}
      <section className="py-24 bg-gradient-to-b from-gray-50 to-white">
        <div className="max-w-5xl mx-auto px-6 lg:px-8 text-center">
          <div className="inline-flex items-center gap-2 bg-accent/10 rounded-full px-4 py-2 mb-8">
            <svg
              className="w-5 h-5 text-accent"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
              />
            </svg>
            <span className="text-accent-dark text-sm font-medium">
              {isZh ? '保持联系' : 'Stay Connected'}
            </span>
          </div>
          <h2 className="text-4xl md:text-5xl lg:text-6xl font-heading font-bold text-primary mb-6">
            {isZh ? '想了解更多？' : 'Want to Learn More?'}
          </h2>
          <p className="text-secondary text-lg max-w-2xl mx-auto mb-12">
            {isZh
              ? '联系我们的团队，了解 Klearvoy 如何为您的下一个项目提供支持。'
              : 'Connect with our team to discover how Klearvoy can support your next project.'}
          </p>
          <Link
            href="/contact"
            className="inline-flex items-center bg-primary text-white px-10 py-4 text-sm font-semibold tracking-wider hover:bg-secondary transition-all duration-300 cursor-pointer rounded-full hover:shadow-lg hover:shadow-primary/25 group"
          >
            {isZh ? '联系我们' : 'Contact Us'}
            <svg
              className="ml-2 w-4 h-4 group-hover:translate-x-1 transition-transform"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M17 8l4 4m0 0l-4 4m4-4H3"
              />
            </svg>
          </Link>
        </div>
      </section>

      {/* Article Detail Modal */}
      {selectedArticle && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-start justify-center z-50 p-4 pt-20 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={getArticleTitle(selectedArticle.id)}
          onClick={() => setSelectedArticle(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-3xl w-full my-8 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Image */}
            <div className="relative h-72 md:h-96">
              <Image
                src={selectedArticle.image}
                alt={getArticleTitle(selectedArticle.id)}
                fill
                className="object-cover rounded-t-2xl"
              />
              <button
                onClick={() => setSelectedArticle(null)}
                aria-label="Close dialog"
                className="absolute top-4 right-4 w-10 h-10 bg-black/50 backdrop-blur-sm rounded-full flex items-center justify-center text-white hover:bg-black/70 transition-colors cursor-pointer z-10"
              >
                <svg
                  className="w-5 h-5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-8">
              <div className="flex items-center gap-3 mb-4">
                <span
                  className={`inline-block px-2.5 py-1 text-xs font-semibold rounded-full ${
                    categoryBadgeColors[selectedArticle.category]
                  }`}
                >
                  {isZh
                    ? categoryLabels[selectedArticle.category].zh
                    : categoryLabels[selectedArticle.category].en}
                </span>
                <span className="text-sm text-gray-400">
                  {formatDate(selectedArticle.date)}
                </span>
              </div>

              <h2 className="text-2xl md:text-3xl font-heading font-bold text-primary mb-6">
                {getArticleTitle(selectedArticle.id)}
              </h2>

              <div className="prose prose-gray max-w-none">
                <p className="text-secondary leading-relaxed mb-6 text-lg">
                  {getArticleDesc(selectedArticle.id)}
                </p>
                <div className="text-secondary leading-relaxed whitespace-pre-line text-base">
                  {getArticleContent(selectedArticle.id)}
                </div>
              </div>

              {/* Modal Footer */}
              <div className="mt-8 pt-6 border-t border-gray-200 flex flex-col sm:flex-row gap-3 justify-between items-center">
                <div className="text-sm text-gray-400">
                  {isZh ? '发布于 ' : 'Published on '}
                  {formatDate(selectedArticle.date)}
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => setSelectedArticle(null)}
                    className="px-6 py-2.5 text-sm font-medium text-gray-600 hover:text-gray-900 transition-colors cursor-pointer rounded-full border border-gray-300 hover:border-gray-400"
                  >
                    {isZh ? '关闭' : 'Close'}
                  </button>
                  <Link
                    href="/contact"
                    className="inline-flex items-center bg-primary text-white px-6 py-2.5 text-sm font-medium tracking-wider hover:bg-secondary transition-colors cursor-pointer rounded-full"
                  >
                    {isZh ? '咨询详情' : 'Inquire'}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
