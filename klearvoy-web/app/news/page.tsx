'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';

interface NewsArticle {
  id: number;
  title: string;
  titleEn: string;
  summary: string;
  summaryEn: string;
  content: string;
  contentEn: string;
  category: string;
  image: string;
  featured: boolean;
  publishedAt: string;
  createdAt: string;
}

const catLabels: Record<string, { en: string; zh: string }> = {
  product: { en: 'Product', zh: '产品发布' },
  exhibition: { en: 'Exhibition', zh: '展会动态' },
  company: { en: 'Company', zh: '公司新闻' },
  industry: { en: 'Industry', zh: '行业洞察' },
};
const badgeColors: Record<string, string> = {
  product: 'bg-blue-50 text-blue-700', exhibition: 'bg-amber-50 text-amber-700',
  company: 'bg-emerald-50 text-emerald-700', industry: 'bg-violet-50 text-violet-700',
};

export default function NewsPage() {
  const { t, i18n } = useTranslation();
  const isZh = i18n.language === 'zh';
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [selectedArticle, setSelectedArticle] = useState<NewsArticle | null>(null);
  const [visibleCount, setVisibleCount] = useState(6);

  useEffect(() => {
    const controller = new AbortController();
    const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';
    fetch(`${API_BASE}/api/public/news`, { signal: controller.signal })
      .then(r => r.json())
      .then(d => { if (d.success && d.data) setArticles(d.data); })
      .catch(err => { if (err.name !== 'AbortError') setError('加载新闻失败，请刷新重试'); })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, []);

  const getTitle = (a: NewsArticle) => isZh ? a.title : (a.titleEn || a.title);
  const getDesc = (a: NewsArticle) => isZh ? a.summary : (a.summaryEn || a.summary);
  const getContent = (a: NewsArticle) => isZh ? a.content : (a.contentEn || a.content);
  const getDate = (a: NewsArticle) => {
    const d = a.publishedAt || a.createdAt;
    return d ? new Date(d).toLocaleDateString(isZh ? 'zh-CN' : 'en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
  };

  const filteredArticles = useMemo(() => {
    let arts = articles;
    if (activeCategory) arts = arts.filter(a => a.category === activeCategory);
    return arts.sort((a, b) => new Date(b.publishedAt || b.createdAt).getTime() - new Date(a.publishedAt || a.createdAt).getTime());
  }, [articles, activeCategory]);

  const visibleArticles = filteredArticles.slice(0, visibleCount);
  const hasMore = visibleCount < filteredArticles.length;
  const featuredArticle = articles.find(a => a.featured);

  const categories = [
    { key: null, label: isZh ? '全部' : 'All' },
    ...Object.entries(catLabels).map(([k, v]) => ({ key: k, label: isZh ? v.zh : v.en })),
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
          <h1 className="text-4xl md:text-5xl font-semibold text-white tracking-tight mb-4">{t('news.title')}</h1>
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
                  {featuredArticle.image ? (
                    <Image src={featuredArticle.image} alt={getTitle(featuredArticle)} fill className="object-cover" sizes="50vw" loading="lazy" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-zinc-100 text-zinc-300"><svg className="w-16 h-16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" /></svg></div>
                  )}
                  <div className="absolute top-4 left-4"><span className="bg-zinc-900 text-white px-3 py-1 text-xs font-medium rounded-full">{isZh ? '精选' : 'Featured'}</span></div>
                </div>
                <div className="p-8 lg:p-12 flex flex-col justify-center bg-zinc-50">
                  <div className="flex items-center gap-3 mb-3">
                    <span className={`inline-block px-2.5 py-1 text-xs font-medium rounded-lg ${badgeColors[featuredArticle.category]}`}>{isZh ? catLabels[featuredArticle.category]?.zh : catLabels[featuredArticle.category]?.en || featuredArticle.category}</span>
                    <span className="text-sm text-zinc-400">{getDate(featuredArticle)}</span>
                  </div>
                  <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-zinc-900 mb-4">{getTitle(featuredArticle)}</h2>
                  <p className="text-zinc-500 leading-relaxed mb-6">{getDesc(featuredArticle)}</p>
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
          {error && (
            <div className="mb-4 p-4 bg-red-50 border border-red-100 text-red-700 rounded-2xl text-sm flex items-center gap-2">
              {error}
              <button onClick={() => window.location.reload()} className="ml-auto text-xs underline cursor-pointer">刷新</button>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {categories.map(cat => (
              <button key={String(cat.key)} onClick={() => { setActiveCategory(cat.key); setVisibleCount(6); }}
                className={`px-5 py-2.5 text-sm font-medium rounded-xl transition-all ${activeCategory === cat.key ? 'bg-zinc-900 text-white' : 'bg-zinc-50 text-zinc-600 hover:bg-zinc-100'}`}>{cat.label}</button>
            ))}
          </div>
        </div>
      </section>

      {/* Grid */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          {loading ? (
            <div className="text-center py-20"><div className="w-8 h-8 border-2 border-zinc-300 border-t-zinc-900 rounded-full animate-spin mx-auto" /></div>
          ) : visibleArticles.length > 0 ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {visibleArticles.map(article => (
                  <div key={article.id} className="group cursor-pointer bg-white rounded-2xl border border-zinc-100 overflow-hidden hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.08)] transition-all duration-300" onClick={() => setSelectedArticle(article)}>
                    <div className="flex flex-col sm:flex-row">
                      <div className="sm:w-52 h-48 sm:h-auto shrink-0 relative bg-zinc-50 overflow-hidden">
                        {article.image ? (
                          <Image src={article.image} alt={getTitle(article)} fill className="object-cover group-hover:scale-105 transition-transform duration-500" sizes="208px" quality={85} loading="lazy" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-zinc-300"><svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" /></svg></div>
                        )}
                        <div className="absolute top-3 left-3"><span className={`inline-block px-2.5 py-1 text-xs font-medium rounded-lg ${badgeColors[article.category]}`}>{isZh ? catLabels[article.category]?.zh : catLabels[article.category]?.en || article.category}</span></div>
                      </div>
                      <div className="flex flex-col justify-center p-5 flex-1 min-w-0">
                        <p className="text-xs text-zinc-400 mb-2">{getDate(article)}</p>
                        <h3 className="text-base font-semibold text-zinc-900 mb-2 line-clamp-2">{getTitle(article)}</h3>
                        <p className="text-sm text-zinc-500 leading-relaxed line-clamp-2 mb-3">{getDesc(article)}</p>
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
              {selectedArticle.image ? (
                <Image src={selectedArticle.image} alt={getTitle(selectedArticle)} fill className="object-cover rounded-t-2xl" />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-zinc-100 text-zinc-300 rounded-t-2xl"><svg className="w-16 h-16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" /></svg></div>
              )}
              <button onClick={() => setSelectedArticle(null)} className="absolute top-4 right-4 w-10 h-10 bg-black/50 rounded-full flex items-center justify-center text-white hover:bg-black/70 transition-colors cursor-pointer z-10"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>
            </div>
            <div className="p-8">
              <div className="flex items-center gap-3 mb-4">
                <span className={`inline-block px-2.5 py-1 text-xs font-medium rounded-lg ${badgeColors[selectedArticle.category]}`}>{isZh ? catLabels[selectedArticle.category]?.zh : catLabels[selectedArticle.category]?.en || selectedArticle.category}</span>
                <span className="text-sm text-zinc-400">{getDate(selectedArticle)}</span>
              </div>
              <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-zinc-900 mb-6">{getTitle(selectedArticle)}</h2>
              <p className="text-zinc-500 leading-relaxed mb-6 text-lg">{getDesc(selectedArticle)}</p>
              <div className="text-zinc-600 leading-relaxed whitespace-pre-line text-base">{getContent(selectedArticle)}</div>
              <div className="mt-8 pt-6 border-t border-zinc-100 flex flex-col sm:flex-row gap-3 justify-between items-center">
                <span className="text-sm text-zinc-400">{isZh ? '发布于 ' : 'Published on '}{getDate(selectedArticle)}</span>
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
