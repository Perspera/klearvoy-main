'use client';

import React, { useState, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';

interface CaseProject {
  id: number;
  title: string;
  titleEn: string;
  description: string;
  descriptionEn: string;
  sector: string;
  image: string;
}

const sectorLabels: Record<string, { zh: string; en: string }> = {
  office: { zh: '办公空间', en: 'Office' },
  hotel: { zh: '酒店', en: 'Hotel' },
  hospital: { zh: '医疗', en: 'Healthcare' },
  education: { zh: '教育', en: 'Education' },
  residential: { zh: '住宅', en: 'Residential' },
  retail: { zh: '商业零售', en: 'Retail' },
};

const sectorBg: Record<string, string> = {
  office: 'bg-blue-50 text-blue-700', hotel: 'bg-amber-50 text-amber-700',
  hospital: 'bg-emerald-50 text-emerald-700', education: 'bg-violet-50 text-violet-700',
  residential: 'bg-rose-50 text-rose-700', retail: 'bg-cyan-50 text-cyan-700',
};

export default function CasesPage() {
  const { t, i18n } = useTranslation();
  const isZh = i18n.language === 'zh';
  const [cases, setCases] = useState<CaseProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeFilter, setActiveFilter] = useState<string | null>(null);
  const [selectedCase, setSelectedCase] = useState<CaseProject | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';
    fetch(`${API_BASE}/api/public/cases`, { signal: controller.signal })
      .then(r => r.json())
      .then(d => { if (d.success && d.data) setCases(d.data); })
      .catch(err => { if (err.name !== 'AbortError') setError('加载案例失败，请刷新重试'); })
      .finally(() => setLoading(false));
  }, []);

  const getName = (c: CaseProject) => isZh ? c.title : (c.titleEn || c.title);
  const getDesc = (c: CaseProject) => isZh ? c.description : (c.descriptionEn || c.description);

  const filteredCases = activeFilter ? cases.filter(c => c.sector === activeFilter) : cases;

  const filters = [
    { key: null, label: isZh ? '全部案例' : 'All Cases' },
    ...Object.entries(sectorLabels).map(([k, v]) => ({ key: k, label: isZh ? v.zh : v.en })),
  ];

  return (
    <div className="min-h-screen bg-white">
      {/* Hero */}
      <section className="relative min-h-[50vh] flex items-center bg-zinc-950 overflow-hidden">
        <div className="absolute inset-0">
          <Image src="/assets/images/team/global-sales-team.png" alt={isZh ? '案例展示' : 'Success Cases'} fill className="object-cover opacity-50" priority sizes="100vw" quality={90} />
          <div className="absolute inset-0 bg-gradient-to-r from-zinc-950 via-zinc-950/60 to-zinc-950/20" />
        </div>
        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 w-full py-24">
          <h1 className="text-4xl md:text-5xl font-semibold text-white tracking-tight mb-4">{t('cases.title')}</h1>
          <p className="text-zinc-400 text-lg max-w-xl">{isZh ? '探索我们在各行业中的专业五金解决方案与项目成果' : 'Explore our professional hardware solutions and project achievements across industries'}</p>
        </div>
      </section>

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
            {filters.map(f => (
              <button key={String(f.key)} onClick={() => setActiveFilter(f.key)}
                className={`px-5 py-2.5 text-sm font-medium rounded-xl transition-all ${activeFilter === f.key ? 'bg-zinc-900 text-white' : 'bg-zinc-50 text-zinc-600 hover:bg-zinc-100'}`}>
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Cases grid */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          {loading ? (
            <div className="text-center py-20"><div className="w-8 h-8 border-2 border-zinc-300 border-t-zinc-900 rounded-full animate-spin mx-auto" /></div>
          ) : filteredCases.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {filteredCases.map(c => {
                const name = getName(c);
                const desc = getDesc(c);
                const sl = sectorLabels[c.sector];
                const sLabel = sl ? (isZh ? sl.zh : sl.en) : c.sector;
                return (
                  <div key={c.id}
                    className="group cursor-pointer bg-white rounded-2xl border border-zinc-100 overflow-hidden hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.08)] transition-all duration-300"
                    onClick={() => setSelectedCase(c)}>
                    <div className="flex flex-col sm:flex-row">
                      <div className="sm:w-60 h-56 sm:h-auto shrink-0 relative bg-zinc-50 overflow-hidden">
                        {c.image ? (
                          <Image src={c.image} alt={name} fill className="object-cover group-hover:scale-105 transition-transform duration-500" sizes="240px" quality={85} loading="lazy" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-zinc-300">
                            <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                          </div>
                        )}
                        <div className="absolute top-3 left-3">
                          <span className={`inline-block px-2.5 py-1 text-xs font-medium rounded-lg ${sectorBg[c.sector]}`}>{sLabel}</span>
                        </div>
                      </div>
                      <div className="flex flex-col justify-center p-6 flex-1 min-w-0">
                        <h3 className="text-lg font-semibold text-zinc-900 mb-2">{name}</h3>
                        <p className="text-sm text-zinc-500 leading-relaxed line-clamp-3 mb-4">{desc}</p>
                        <span className="inline-flex items-center text-sm font-medium text-zinc-600 group-hover:text-zinc-900 transition-colors gap-1">
                          {isZh ? '查看详情' : 'View Details'}
                          <svg className="w-4 h-4 group-hover:translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-20">
              <svg className="w-16 h-16 text-zinc-200 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
              <h3 className="text-lg font-medium text-zinc-700 mb-2">{isZh ? '该分类暂无案例' : 'No cases in this category'}</h3>
              <button onClick={() => setActiveFilter(null)} className="text-zinc-900 font-medium hover:underline cursor-pointer">{isZh ? '查看全部案例' : 'View all cases'}</button>
            </div>
          )}
        </div>
      </section>

      {/* CTA */}
      <section className="py-24 bg-zinc-50">
        <div className="max-w-2xl mx-auto px-6 lg:px-8 text-center">
          <h2 className="text-3xl font-semibold tracking-tight text-zinc-900 mb-4">{isZh ? '准备好开始您的项目了吗？' : 'Ready to Start Your Project?'}</h2>
          <p className="text-zinc-500 mb-8">{isZh ? '无论是商业空间还是住宅项目，我们的专业团队都能为您提供定制化的五金解决方案。' : 'From commercial spaces to residential projects, our expert team provides tailored hardware solutions for your needs.'}</p>
          <div className="flex gap-4 justify-center">
            <Link href="/contact" className="bg-zinc-900 text-white px-8 py-4 text-sm font-semibold rounded-2xl hover:bg-zinc-800 transition-all active:scale-[0.98] inline-flex items-center gap-2">{isZh ? '联系我们' : 'Contact Us'} <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg></Link>
            <Link href="/products" className="border border-zinc-200 text-zinc-900 px-8 py-4 text-sm font-semibold rounded-2xl hover:bg-zinc-50 transition-all">{isZh ? '浏览产品' : 'Browse Products'}</Link>
          </div>
        </div>
      </section>

      {/* Modal */}
      {selectedCase && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true" onClick={() => setSelectedCase(null)}>
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="relative h-72 md:h-96">
              {selectedCase.image ? (
                <Image src={selectedCase.image} alt={getName(selectedCase)} fill className="object-cover rounded-t-2xl" />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-zinc-100 text-zinc-300 rounded-t-2xl">
                  <svg className="w-16 h-16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                </div>
              )}
              <button onClick={() => setSelectedCase(null)} className="absolute top-4 right-4 w-10 h-10 bg-black/50 rounded-full flex items-center justify-center text-white hover:bg-black/70 transition-colors cursor-pointer">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
              <div className="absolute bottom-4 left-4">
                <span className={`inline-block px-3 py-1 text-xs font-medium rounded-lg ${sectorBg[selectedCase.sector]}`}>
                  {(() => { const sl = sectorLabels[selectedCase.sector]; return sl ? (isZh ? sl.zh : sl.en) : selectedCase.sector; })()}
                </span>
              </div>
            </div>
            <div className="p-8">
              <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 mb-4">{getName(selectedCase)}</h2>
              <p className="text-zinc-500 leading-relaxed mb-6">{getDesc(selectedCase)}</p>
              <div className="flex justify-end gap-3">
                <Link href={`/contact?subject=${encodeURIComponent(`${isZh ? '项目咨询' : 'Project Inquiry'} - ${getName(selectedCase)}`)}`}
                  className="bg-zinc-900 text-white py-3 px-6 text-sm font-medium rounded-2xl hover:bg-zinc-800 transition-colors text-center">{isZh ? '咨询类似项目' : 'Inquire About Similar Project'}</Link>
                <button onClick={() => setSelectedCase(null)} className="px-6 py-3 text-sm font-medium text-zinc-500 hover:text-zinc-900 transition-colors cursor-pointer">{isZh ? '关闭' : 'Close'}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
