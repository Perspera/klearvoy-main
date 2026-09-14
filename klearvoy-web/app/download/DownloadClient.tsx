'use client';

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { apiClient } from '@/lib/api';
import EmailCaptureModal from '@/components/EmailCaptureModal';

type ResourceCategory = 'catalog' | 'specsheet' | 'guide' | 'brochure' | 'video';
interface DownloadItem { id: string; category: ResourceCategory; titleKey: string; descKey: string; fileUrl?: string; fileSize?: string; fileFormat?: string; isVideo?: boolean; thumbnail?: string; }

const resources: DownloadItem[] = [
  { id: 'catalog-2026', category: 'catalog', titleKey: 'download.catalog1.name', descKey: 'download.catalog1.desc', fileUrl: '/assets/catalogs/new-klearvoy-catalog-2026.pdf', fileSize: '3.5 MB', fileFormat: 'PDF', thumbnail: '/assets/images/products/engineering-solution-scene.png' },
  { id: 'closet-catalog', category: 'catalog', titleKey: 'download.catalog2.name', descKey: 'download.catalog2.desc', fileUrl: '/assets/catalogs/closet-accessories.pdf', fileSize: '3.8 MB', fileFormat: 'PDF', thumbnail: '/assets/images/products/wardrobe-handle-butterfly.png' },
  { id: 'factory-overview', category: 'video', titleKey: 'download.videos.factoryOverview', descKey: 'download.videos.factoryOverviewDesc', isVideo: true, thumbnail: '/assets/images/company/production-equipment-reference.png' },
  { id: 'production-line', category: 'video', titleKey: 'download.videos.productionLine', descKey: 'download.videos.productionLineDesc', isVideo: true, thumbnail: '/assets/images/hero/home-banner-bg.png' },
  { id: 'factory-showcase', category: 'video', titleKey: 'download.videos.factoryShowcase', descKey: 'download.videos.factoryShowcaseDesc', isVideo: true, thumbnail: '/assets/images/team/global-sales-team.png' },
];

const videoFiles: Record<string, string> = { 'factory-overview': '/assets/videos/factory-overview.mp4', 'production-line': '/assets/videos/factory-production-line.mp4', 'factory-showcase': '/assets/videos/factory-showcase-20260422.mp4' };

export default function DownloadClient() {
  const { t } = useTranslation();
  const [activeCategory, setActiveCategory] = useState<ResourceCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [previewVideo, setPreviewVideo] = useState<string | null>(null);
  const [emailCapture, setEmailCapture] = useState<{ name: string; url: string } | null>(null);
  const [productSeries, setProductSeries] = useState<{ id: number; name: string }[]>([]);
  const [productCount, setProductCount] = useState(0);
  const [fetchError, setFetchError] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [seriesRes, productsRes] = await Promise.all([apiClient.getSeries(), apiClient.getProducts(0, 1)]);
        if (seriesRes.success && seriesRes.data) setProductSeries(seriesRes.data as unknown as { id: number; name: string }[]);
        if (productsRes.success && productsRes.data) setProductCount((productsRes.data as { totalElements?: number }).totalElements || 0);
        setFetchError(false);
      } catch {
        // OP-54②：此前 catch {} 完全吞错，系列/产品数拉不到时无任何用户可见反馈
        setFetchError(true);
      }
    };
    fetchData();
  }, []);

  const handleDownload = useCallback((item: DownloadItem) => {
    if (item.isVideo || !item.fileUrl) return;
    setEmailCapture({ name: t(item.titleKey), url: item.fileUrl });
  }, [t]);

  const filters: { key: ResourceCategory | 'all'; label: string }[] = [
    { key: 'all', label: t('download.categories.all') }, { key: 'catalog', label: t('download.categories.catalog') }, { key: 'specsheet', label: t('download.categories.specsheet') }, { key: 'guide', label: t('download.categories.guide') }, { key: 'brochure', label: t('download.categories.brochure') }, { key: 'video', label: t('download.categories.video') },
  ];

  const filteredResources = useMemo(() => {
    let result = resources;
    if (activeCategory !== 'all') result = result.filter(r => r.category === activeCategory);
    if (searchQuery.trim()) { const q = searchQuery.toLowerCase(); result = result.filter(r => t(r.titleKey).toLowerCase().includes(q) || t(r.descKey).toLowerCase().includes(q)); }
    return result;
  }, [activeCategory, searchQuery, t]);

  return (
    <div className="min-h-screen bg-white">
      {/* Hero */}
      <section className="relative min-h-[40vh] flex items-center bg-zinc-950 overflow-hidden">
        <div className="absolute inset-0">
          <Image src="/assets/images/hero/home-banner-bg.png" alt={t('download.title')} fill className="object-cover opacity-50" preload sizes="100vw" quality={90} />
          <div className="absolute inset-0 bg-gradient-to-r from-zinc-950 via-zinc-950/60 to-zinc-950/20" />
        </div>
        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 w-full py-24">
          <h1 className="text-4xl md:text-5xl font-semibold text-white tracking-tight mb-4">{t('download.title')}</h1>
          <p className="text-zinc-400 text-lg max-w-xl">{t('download.subtitle')}</p>
        </div>
      </section>

      {/* Filter + Search */}
      <section className="py-6 bg-white sticky top-16 z-20 border-b border-zinc-100">
        <div className="max-w-7xl mx-auto px-6 lg:px-8 flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
          <div className="flex flex-wrap gap-2">
            {filters.map(f => (
              <button key={f.key} onClick={() => setActiveCategory(f.key)}
                className={`px-4 py-2 text-sm font-medium rounded-xl transition-all ${activeCategory === f.key ? 'bg-zinc-900 text-white' : 'bg-zinc-50 text-zinc-600 hover:bg-zinc-100'}`}>{f.label}</button>
            ))}
          </div>
          <div className="relative w-full sm:w-56">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
            <input type="text" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder={t('download.searchPlaceholder')}
              className="w-full pl-10 pr-4 py-2.5 bg-zinc-50 border border-zinc-200 rounded-2xl text-sm outline-none focus:border-zinc-400 transition-all" />
          </div>
        </div>
      </section>

      {/* Grid — 2-col zig-zag */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          {filteredResources.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {filteredResources.map(item => (
                <div key={item.id} className="group bg-white rounded-2xl border border-zinc-100 overflow-hidden hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.08)] transition-all duration-300">
                  <div className="flex flex-col sm:flex-row">
                    {item.thumbnail && (
                      <div className="sm:w-52 h-48 sm:h-auto shrink-0 relative bg-zinc-50 overflow-hidden">
                        <Image src={item.thumbnail} alt={t(item.titleKey)} fill className="object-cover group-hover:scale-105 transition-transform duration-500" sizes="208px" quality={85} loading="lazy" />
                        {item.isVideo && (
                          <div className="absolute inset-0 flex items-center justify-center">
                            <div className="w-12 h-12 bg-white/90 rounded-full flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform cursor-pointer" onClick={() => setPreviewVideo(videoFiles[item.id])}>
                              <svg className="w-5 h-5 text-zinc-900 ml-0.5" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" /></svg>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                    <div className="flex flex-col justify-center p-5 flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="text-xs font-medium text-zinc-400 uppercase">{t(`download.categories.${item.category}`)}</span>
                        {item.fileFormat && <span className="text-xs text-zinc-300">{item.fileFormat}</span>}
                        {item.fileSize && <span className="text-xs text-zinc-300">{item.fileSize}</span>}
                      </div>
                      <h3 className="text-base font-semibold text-zinc-900 mb-1">{t(item.titleKey)}</h3>
                      <p className="text-sm text-zinc-500 leading-relaxed line-clamp-2 mb-4">{t(item.descKey)}</p>
                      <div>
                        {item.isVideo ? (
                          <button onClick={() => setPreviewVideo(videoFiles[item.id])}
                            className="inline-flex items-center gap-2 text-sm font-medium text-zinc-900 border border-zinc-200 rounded-xl px-5 py-2 hover:bg-zinc-50 transition-colors cursor-pointer">
                            <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" /></svg>
                            {t('download.preview')}
                          </button>
                        ) : (
                          <button onClick={() => handleDownload(item)}
                            className="inline-flex items-center gap-2 text-sm font-medium bg-zinc-900 text-white rounded-xl px-5 py-2 hover:bg-zinc-800 transition-colors cursor-pointer">
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                            {t('download.download')}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-20">
              <svg className="w-16 h-16 text-zinc-200 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" /></svg>
              <h3 className="text-lg font-medium text-zinc-700 mb-2">{t('download.noResults')}</h3>
              <button onClick={() => { setActiveCategory('all'); setSearchQuery(''); }} className="text-zinc-900 font-medium hover:underline cursor-pointer">{t('download.viewAllResources')}</button>
            </div>
          )}
        </div>
      </section>

      {/* Product Links */}
      {/* OP-54②：取数失败给出可见提示（此前静默无反馈） */}
      {fetchError && (
        <section className="py-10 bg-zinc-50">
          <div className="max-w-7xl mx-auto px-6 lg:px-8">
            <p role="alert" className="p-4 bg-amber-50 border border-amber-200 text-amber-700 text-sm rounded-xl">
              {t('download.seriesLoadFailed')}
            </p>
          </div>
        </section>
      )}
      {productSeries.length > 0 && (
        <section className="py-16 bg-zinc-50">
          <div className="max-w-7xl mx-auto px-6 lg:px-8">
            <div className="mb-8">
              <p className="text-xs font-medium uppercase tracking-[0.2em] text-zinc-400 mb-2">{t('download.productResources')}</p>
              <h2 className="text-2xl font-semibold tracking-tight text-zinc-900">{t('download.browseProducts', { count: productCount })}</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/products" className="inline-flex items-center gap-2 bg-zinc-900 text-white px-5 py-2.5 text-sm font-medium rounded-xl hover:bg-zinc-800 transition-colors">{t('download.viewAllProducts')}</Link>
              {productSeries.map(s => <Link key={s.id} href="/products" className="inline-flex items-center gap-2 bg-white border border-zinc-200 text-zinc-700 px-5 py-2.5 text-sm font-medium rounded-xl hover:bg-zinc-50 transition-colors">{s.name}</Link>)}
            </div>
          </div>
        </section>
      )}

      {/* CTA */}
      <section className="py-24 bg-white">
        <div className="max-w-2xl mx-auto px-6 lg:px-8 text-center">
          <h3 className="text-2xl font-semibold tracking-tight text-zinc-900 mb-3">{t('download.contactForMore')}</h3>
          <p className="text-zinc-500 mb-8">{t('download.contactCTA')}</p>
          {/* subject 此前是硬编码中文 '定制资料请求'：其余 9 种语言的访客点进来，
              联系表单里会看到一句中文主题。改走语言包，并用 type=custom 显式声明类型。 */}
          <Link href={`/contact?type=custom&subject=${encodeURIComponent(t('contact.subjects.custom'))}`} className="inline-flex items-center bg-zinc-900 text-white px-10 py-4 text-sm font-semibold rounded-2xl hover:bg-zinc-800 transition-all active:scale-[0.98] gap-2">{t('download.requestCustom')} <svg className="w-4 h-4 rtl:rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg></Link>
        </div>
      </section>

      {/* Modals */}
      <EmailCaptureModal isOpen={emailCapture !== null} resourceName={emailCapture?.name || ''} downloadUrl={emailCapture?.url || ''} onClose={() => setEmailCapture(null)} />
      {previewVideo && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4" role="dialog" onClick={() => setPreviewVideo(null)}>
          <div className="relative max-w-4xl w-full bg-black rounded-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
            <button onClick={() => setPreviewVideo(null)} className="absolute top-4 right-4 w-10 h-10 bg-black/50 rounded-full flex items-center justify-center text-white hover:bg-black/70 transition-colors cursor-pointer z-10"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>
            <video src={previewVideo} controls autoPlay className="w-full max-h-[80vh]" />
          </div>
        </div>
      )}
    </div>
  );
}
