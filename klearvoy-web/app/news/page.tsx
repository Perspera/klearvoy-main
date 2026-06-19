'use client';

import React, { useState, useMemo } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';

type NewsCategory = 'product' | 'exhibition' | 'company' | 'industry';
interface NewsArticle { id: string; date: string; category: NewsCategory; featured: boolean; image: string; }

const newsArticles: NewsArticle[] = [
  { id: 'new-product-line-2026', date: '2026-05-15', category: 'product', featured: true, image: '/assets/images/products/wardrobe-handle-butterfly.png' },
  { id: 'canton-fair-2026', date: '2026-04-20', category: 'exhibition', featured: true, image: '/assets/images/team/global-sales-team.png' },
  { id: 'factory-expansion', date: '2026-03-10', category: 'company', featured: false, image: '/assets/images/company/production-equipment-reference.png' },
  { id: 'smart-hardware-trend', date: '2026-02-25', category: 'industry', featured: false, image: '/assets/images/products/engineering-solution-scene.png' },
  { id: 'sustainability-initiative', date: '2026-01-18', category: 'company', featured: false, image: '/assets/images/products/premium-board-materials.png' },
  { id: 'european-market-entry', date: '2025-12-05', category: 'company', featured: false, image: '/assets/images/team/global-sales-team.png' },
  { id: 'hotel-partnership', date: '2025-11-20', category: 'product', featured: false, image: '/assets/images/products/wardrobe-handle-butterfly.png' },
  { id: 'design-award-2025', date: '2025-10-08', category: 'company', featured: false, image: '/assets/images/products/engineering-solution-scene.png' },
];

const catLabels: Record<NewsCategory, { en: string; zh: string }> = {
  product: { en: 'Product', zh: '产品发布' }, exhibition: { en: 'Exhibition', zh: '展会动态' }, company: { en: 'Company', zh: '公司新闻' }, industry: { en: 'Industry', zh: '行业洞察' },
};
const badgeColors: Record<NewsCategory, string> = { product: 'bg-blue-50 text-blue-700', exhibition: 'bg-amber-50 text-amber-700', company: 'bg-emerald-50 text-emerald-700', industry: 'bg-violet-50 text-violet-700' };

export default function NewsPage() {
  const { t, i18n } = useTranslation();
  const isZh = i18n.language === 'zh';
  const [activeCategory, setActiveCategory] = useState<NewsCategory | null>(null);
  const [selectedArticle, setSelectedArticle] = useState<NewsArticle | null>(null);
  const [visibleCount, setVisibleCount] = useState(6);

  const filteredArticles = useMemo(() => {
    let arts = newsArticles; if (activeCategory) arts = arts.filter(a => a.category === activeCategory);
    return arts.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [activeCategory]);

  const visibleArticles = filteredArticles.slice(0, visibleCount);
  const hasMore = visibleCount < filteredArticles.length;
  const featuredArticle = newsArticles.find(a => a.featured);

  const getTitle = (id: string) => t(`news.${id}.title`);
  const getDesc = (id: string) => t(`news.${id}.description`);
  const getContent = (id: string) => t(`news.${id}.content`);
  const formatDate = (d: string) => new Date(d).toLocaleDateString(isZh ? 'zh-CN' : 'en-US', { year: 'numeric', month: 'long', day: 'numeric' });

  const categories: { key: NewsCategory | null; label: string }[] = [
    { key: null, label: isZh ? '全部' : 'All' }, { key: 'product', label: isZh ? '产品' : 'Product' }, { key: 'exhibition', label: isZh ? '展会' : 'Exhibition' }, { key: 'company', label: isZh ? '公司' : 'Company' }, { key: 'industry', label: isZh ? '行业' : 'Industry' },
  ];

  return (
    <div className="min-h-screen bg-white">
      {/* Hero */}
      <section className="relative min-h-[50vh] flex items-center bg-zinc-950 overflow-hidden">
        <div className="absolute inset-0">
          <Image src="/assets/images/company/production-equipment-reference.png" alt={isZh ? '新闻动态' : 'News'} fill className="object-cover opacity-50" priority sizes="100vw" quality={90} />
          <div className="absolute inset-0 bg-gradient-to-r from-zinc-950 via-zinc-950/60 to-zinc-950/20" />
        </div>
        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 w-full py-24">
          <h1 className="text-4xl md:text-5xl font-semibold text-white tracking-tight mb-4">{isZh ? '新闻动态' : 'News & Insights'}</h1>
          <p className="text-zinc-400 text-lg max-w-xl">{isZh ? '了解 Klearvoy 最新产品发布、展会活动与行业趋势' : 'Stay informed about product launches, exhibitions, and industry trends'}</p>
        </div>
      </section>

      {/* Featured */}
      {featuredArticle && (
        <section className="py-16 bg-white">
          <div className="max-w-7xl mx-auto px-6 lg:px-8">
            <div className="relative rounded-2xl overflow-hidden border border-zinc-100 hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.08)] transition-all duration-300 cursor-pointer" onClick={() => setSelectedArticle(featuredArticle)}>
              <div className="grid grid-cols-1 lg:grid-cols-2">
                <div className="relative h-72 lg:h-96">
                  <Image src={featuredArticle.image} alt={getTitle(featuredArticle.id)} fill className="object-cover group-hover:scale-105 transition-transform duration-500" sizes="50vw" loading="lazy" />
                  <div className="absolute top-4 left-4"><span className="bg-zinc-900 text-white px-3 py-1 text-xs font-medium rounded-full">{isZh ? '精选' : 'Featured'}</span></div>
                </div>
                <div className="p-8 lg:p-12 flex flex-col justify-center bg-zinc-50">
                  <div className="flex items-center gap-3 mb-3">
                    <span className={`inline-block px-2.5 py-1 text-xs font-medium rounded-lg ${badgeColors[featuredArticle.category]}`}>{isZh ? catLabels[featuredArticle.category].zh : catLabels[featuredArticle.category].en}</span>
                    <span className="text-sm text-zinc-400">{formatDate(featuredArticle.date)}</span>
                  </div>
                  <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-zinc-900 mb-4">{getTitle(featuredArticle.id)}</h2>
                  <p className="text-zinc-500 leading-relaxed mb-6">{getDesc(featuredArticle.id)}</p>
                  <span className="inline-flex items-center text-sm font-medium text-zinc-600 gap-1">{isZh ? '阅读全文' : 'Read Full Article'} <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg></span>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Filter */}
      <section className="py-8 bg-white sticky top-16 z-20 border-b border-zinc-100">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="flex flex-wrap gap-2">
            {categories.map(cat => (
              <button key={String(cat.key)} onClick={() => { setActiveCategory(cat.key); setVisibleCount(6); }}
                className={`px-5 py-2.5 text-sm font-medium rounded-xl transition-all ${activeCategory === cat.key ? 'bg-zinc-900 text-white' : 'bg-zinc-50 text-zinc-600 hover:bg-zinc-100'}`}>{cat.label}</button>
            ))}
          </div>
        </div>
      </section>

      {/* Grid — 2-col */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          {visibleArticles.length > 0 ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {visibleArticles.map(article => (
                  <div key={article.id} className="group cursor-pointer bg-white rounded-2xl border border-zinc-100 overflow-hidden hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.08)] transition-all duration-300" onClick={() => setSelectedArticle(article)}>
                    <div className="flex flex-col sm:flex-row">
                      <div className="sm:w-52 h-48 sm:h-auto shrink-0 relative bg-zinc-50 overflow-hidden">
                        <Image src={article.image} alt={getTitle(article.id)} fill className="object-cover group-hover:scale-105 transition-transform duration-500" sizes="208px" quality={85} loading="lazy" />
                        <div className="absolute top-3 left-3"><span className={`inline-block px-2.5 py-1 text-xs font-medium rounded-lg ${badgeColors[article.category]}`}>{isZh ? catLabels[article.category].zh : catLabels[article.category].en}</span></div>
                      </div>
                      <div className="flex flex-col justify-center p-5 flex-1 min-w-0">
                        <p className="text-xs text-zinc-400 mb-2">{formatDate(article.date)}</p>
                        <h3 className="text-base font-semibold text-zinc-900 mb-2 line-clamp-2">{getTitle(article.id)}</h3>
                        <p className="text-sm text-zinc-500 leading-relaxed line-clamp-2 mb-3">{getDesc(article.id)}</p>
                        <span className="text-sm font-medium text-zinc-600 group-hover:text-zinc-900 transition-colors">{isZh ? '阅读更多' : 'Read More'} &rarr;</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {hasMore && (
                <div className="text-center mt-12">
                  <button onClick={() => setVisibleCount(c => c + 6)} className="inline-flex items-center bg-zinc-900 text-white px-10 py-4 text-sm font-semibold rounded-2xl hover:bg-zinc-800 transition-all active:scale-[0.98] cursor-pointer gap-2">
                    {isZh ? '加载更多' : 'Load More'}
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" /></svg>
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="text-center py-20">
              <svg className="w-16 h-16 text-zinc-200 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" /></svg>
              <h3 className="text-lg font-medium text-zinc-700 mb-2">{isZh ? '该分类暂无新闻' : 'No news in this category'}</h3>
              <button onClick={() => { setActiveCategory(null); setVisibleCount(6); }} className="text-zinc-900 font-medium hover:underline cursor-pointer">{isZh ? '查看全部新闻' : 'View all news'}</button>
            </div>
          )}
        </div>
      </section>

      {/* CTA */}
      <section className="py-24 bg-zinc-50">
        <div className="max-w-2xl mx-auto px-6 lg:px-8 text-center">
          <h2 className="text-3xl font-semibold tracking-tight text-zinc-900 mb-4">{isZh ? '想了解更多？' : 'Want to Learn More?'}</h2>
          <p className="text-zinc-500 mb-8">{isZh ? '联系我们的团队，了解 Klearvoy 如何为您的下一个项目提供支持。' : 'Connect with our team to discover how Klearvoy can support your next project.'}</p>
          <Link href="/contact" className="inline-flex items-center bg-zinc-900 text-white px-10 py-4 text-sm font-semibold rounded-2xl hover:bg-zinc-800 transition-all active:scale-[0.98] gap-2">{isZh ? '联系我们' : 'Contact Us'} <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg></Link>
        </div>
      </section>

      {/* Modal */}
      {selectedArticle && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-start justify-center z-50 p-4 pt-20 overflow-y-auto" role="dialog" onClick={() => setSelectedArticle(null)}>
          <div className="bg-white rounded-2xl max-w-3xl w-full my-8" onClick={e => e.stopPropagation()}>
            <div className="relative h-72 md:h-96">
              <Image src={selectedArticle.image} alt={getTitle(selectedArticle.id)} fill className="object-cover rounded-t-2xl" />
              <button onClick={() => setSelectedArticle(null)} className="absolute top-4 right-4 w-10 h-10 bg-black/50 rounded-full flex items-center justify-center text-white hover:bg-black/70 transition-colors cursor-pointer z-10"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>
            </div>
            <div className="p-8">
              <div className="flex items-center gap-3 mb-4">
                <span className={`inline-block px-2.5 py-1 text-xs font-medium rounded-lg ${badgeColors[selectedArticle.category]}`}>{isZh ? catLabels[selectedArticle.category].zh : catLabels[selectedArticle.category].en}</span>
                <span className="text-sm text-zinc-400">{formatDate(selectedArticle.date)}</span>
              </div>
              <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-zinc-900 mb-6">{getTitle(selectedArticle.id)}</h2>
              <p className="text-zinc-500 leading-relaxed mb-6 text-lg">{getDesc(selectedArticle.id)}</p>
              <div className="text-zinc-600 leading-relaxed whitespace-pre-line text-base">{getContent(selectedArticle.id)}</div>
              <div className="mt-8 pt-6 border-t border-zinc-100 flex flex-col sm:flex-row gap-3 justify-between items-center">
                <span className="text-sm text-zinc-400">{isZh ? '发布于 ' : 'Published on '}{formatDate(selectedArticle.date)}</span>
                <div className="flex gap-3">
                  <button onClick={() => setSelectedArticle(null)} className="px-6 py-2.5 text-sm font-medium text-zinc-500 hover:text-zinc-900 transition-colors cursor-pointer rounded-2xl border border-zinc-200">{isZh ? '关闭' : 'Close'}</button>
                  <Link href="/contact" className="inline-flex items-center bg-zinc-900 text-white px-6 py-2.5 text-sm font-medium rounded-2xl hover:bg-zinc-800 transition-colors">{isZh ? '咨询详情' : 'Inquire'}</Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
