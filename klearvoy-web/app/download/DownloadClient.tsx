'use client';

import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { apiClient } from '@/lib/api';
import { seriesDisplayName, seriesKeyFromGroup, type SeriesItem } from '@/lib/catalog';
import { DOWNLOAD_CATEGORIES, downloadFilterPath, parseDownloadQuery, type DownloadCategoryFilter, type ResourceCategory } from '@/lib/download-query';
import { useFocusTrap } from '@/lib/useFocusTrap';
import EmailCaptureModal from '@/components/EmailCaptureModal';
import CtaBand from '@/components/layout/CtaBand';
import { ArrowRight, DocumentDuplicate, Download, MagnifyingGlass, XMark } from '@/components/icons';

interface DownloadItem { id: string; category: ResourceCategory; titleKey: string; descKey: string; fileUrl?: string; fileSize?: string; fileFormat?: string; isVideo?: boolean; thumbnail?: string; }

const resources: DownloadItem[] = [
  { id: 'catalog-2026', category: 'catalog', titleKey: 'download.catalog1.name', descKey: 'download.catalog1.desc', fileUrl: '/assets/catalogs/new-klearvoy-catalog-2026.pdf', fileSize: '3.5 MB', fileFormat: 'PDF', thumbnail: '/assets/images/products/engineering-solution-scene.png' },
  { id: 'closet-catalog', category: 'catalog', titleKey: 'download.catalog2.name', descKey: 'download.catalog2.desc', fileUrl: '/assets/catalogs/closet-accessories.pdf', fileSize: '3.8 MB', fileFormat: 'PDF', thumbnail: '/assets/images/products/wardrobe-handle-butterfly.png' },
  { id: 'factory-overview', category: 'video', titleKey: 'download.videos.factoryOverview', descKey: 'download.videos.factoryOverviewDesc', isVideo: true, thumbnail: '/assets/images/company/production-equipment-reference.png' },
  { id: 'production-line', category: 'video', titleKey: 'download.videos.productionLine', descKey: 'download.videos.productionLineDesc', isVideo: true, thumbnail: '/assets/images/hero/home-banner-bg.png' },
  { id: 'factory-showcase', category: 'video', titleKey: 'download.videos.factoryShowcase', descKey: 'download.videos.factoryShowcaseDesc', isVideo: true, thumbnail: '/assets/images/team/global-sales-team.png' },
];

const videoFiles: Record<string, string> = { 'factory-overview': '/assets/videos/factory-overview.mp4', 'production-line': '/assets/videos/factory-production-line.mp4', 'factory-showcase': '/assets/videos/factory-showcase-20260422.mp4' };

/**
 * 取预览视频地址；没有对应文件时返回 `null`。
 *
 * `isVideo: true` 的条目**理应**都在 `videoFiles` 里（上面的 `id` 就是键），但两者是分开维护的：
 * 只加 `isVideo` 忘了加视频文件时，旧写法会把 `undefined` 直接塞进 `previewVideo`，
 * 结果是打开一个 `src` 为空的预览弹窗（黑框，无报错）。这里显式归一成 `null`，
 * 调用方据此就能走"不打开预览"而不是"打开一个坏掉的预览"。
 */
function videoSrc(id: string): string | null {
  return videoFiles[id] ?? null;
}

/**
 * 预览弹层与 `<video>` 的可访问名。地址来自 `videoFiles`，标题仍在 `resources` 里，
 * 两边用同一个 `id` 对齐；对不上时退回「预览」，避免弹层没有名字。
 */
function previewTitleKey(src: string): string {
  const id = Object.keys(videoFiles).find((key) => videoFiles[key] === src);
  return resources.find((item) => item.id === id)?.titleKey ?? 'download.preview';
}

export default function DownloadClient() {
  const { t, i18n } = useTranslation();
  // 与 ProductsClient 同一口径：显示名按当前语言取（seriesDisplayName），链接键优先 slug。
  const lang = i18n.language;
  const router = useRouter();
  const searchParams = useSearchParams();
  // URL 是唯一状态源（与 products/cases/news 同口径）：刷新保留、后退撤销、链接可分享。
  // 弹层预览态（previewVideo / emailCapture）不是筛选条件，仍留在本地 state。
  const { category: activeCategory, q: searchQuery } = parseDownloadQuery(
    Object.fromEntries(searchParams.entries()),
  );
  const [previewVideo, setPreviewVideo] = useState<string | null>(null);
  const [emailCapture, setEmailCapture] = useState<{ name: string; url: string } | null>(null);
  const [productSeries, setProductSeries] = useState<SeriesItem[]>([]);
  const [productCount, setProductCount] = useState(0);
  const [fetchError, setFetchError] = useState(false);
  const previewDialogRef = useRef<HTMLDivElement>(null);
  // 与 EmailCaptureModal / AdminDialog 同一套：打开时焦点进弹层，Tab 不逃出，关闭时还给打开者。
  useFocusTrap(previewDialogRef, previewVideo !== null);

  useEffect(() => {
    let cancelled = false;
    const fetchData = async () => {
      // KV-47：用 allSettled 而不是 all —— 系列或产品数任一失败时，另一个已成功的结果
      // 也要落地展示；卸载后丢弃迟到的响应，避免对已卸载组件 setState。
      const [seriesResult, productsResult] = await Promise.allSettled([
        apiClient.getSeries(),
        apiClient.getProducts(0, 1),
      ]);
      if (cancelled) return;
      let failed = false;
      if (seriesResult.status === 'fulfilled' && seriesResult.value.success && seriesResult.value.data) {
        setProductSeries(seriesResult.value.data);
      } else {
        failed = true;
      }
      if (productsResult.status === 'fulfilled' && productsResult.value.success && productsResult.value.data) {
        setProductCount((productsResult.value.data as { totalElements?: number }).totalElements || 0);
      } else {
        failed = true;
      }
      // OP-54②：此前 catch {} 完全吞错，系列/产品数拉不到时无任何用户可见反馈
      setFetchError(failed);
    };
    fetchData();
    return () => {
      cancelled = true;
    };
  }, []);

  // Escape 不在 useFocusTrap 里：那个原语只负责焦点循环与归还，关不关闭由各弹层自己决定。
  useEffect(() => {
    if (!previewVideo) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewVideo(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [previewVideo]);

  // 打开期间锁定背景滚动（与 EmailCaptureModal / AdminDialog 同一口径）。
  // 保存原值再还原：别直接写回 ''，那会把别的组件设过的 overflow 抹掉。
  useEffect(() => {
    if (!previewVideo) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [previewVideo]);

  const handleDownload = useCallback((item: DownloadItem) => {
    if (item.isVideo || !item.fileUrl) return;
    setEmailCapture({ name: t(item.titleKey), url: item.fileUrl });
  }, [t]);

  const filters: { key: DownloadCategoryFilter; label: string }[] = [
    { key: 'all', label: t('download.categories.all') },
    ...DOWNLOAD_CATEGORIES.map(key => ({ key, label: t(`download.categories.${key}`) })),
  ];

  /** 搜索走真实导航改写 URL（分类 chips 走 Link），保持"URL 唯一状态源"。 */
  const submitSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const raw = new FormData(event.currentTarget).get('q');
    router.push(downloadFilterPath({ category: activeCategory, q: typeof raw === 'string' ? raw : '' }));
  };

  const filteredResources = useMemo(() => {
    let result = resources;
    if (activeCategory !== 'all') result = result.filter(r => r.category === activeCategory);
    if (searchQuery.trim()) { const q = searchQuery.toLowerCase(); result = result.filter(r => t(r.titleKey).toLowerCase().includes(q) || t(r.descKey).toLowerCase().includes(q)); }
    return result;
  }, [activeCategory, searchQuery, t]);

  return (
    <div className="min-h-dvh bg-white">
      {/* Hero */}
      <section className="relative flex min-h-[min(340px,62svh)] items-center overflow-hidden bg-ink">
        <div className="absolute inset-0">
          <Image src="/assets/images/hero/home-banner-bg.png" alt="" fill className="object-cover opacity-50" preload sizes="100vw" quality={90} />
          <div className="absolute inset-0 bg-gradient-to-r rtl:bg-gradient-to-l from-ink via-ink/60 to-ink/25" />
        </div>
        <div className="relative z-10 mx-auto w-full max-w-7xl px-6 py-16 lg:px-8 lg:py-hero">
          <span aria-hidden="true" className="mb-5 block h-[3px] w-9 rounded-full bg-accent" />
          <h1 className="mb-4 text-h1 text-white">{t('download.title')}</h1>
          <p className="max-w-xl text-body text-zinc-400">{t('download.subtitle')}</p>
        </div>
      </section>

      {/* Filter + Search */}
      {/* top-nav = 滚动后实底导航高度（globals.css 的 --nav-height，现为 80px）。 */}
      <section className="sticky top-nav z-20 border-b border-[var(--border-soft)] bg-[var(--surface)] py-4">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-3 px-6 lg:flex-row lg:items-center lg:px-8">
          <div className="-mx-6 flex flex-nowrap gap-2 overflow-x-auto px-6 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:mx-0 lg:px-0">
            {filters.map(f => (
              <Link key={f.key} href={downloadFilterPath({ category: f.key, q: searchQuery })} aria-current={activeCategory === f.key ? 'true' : undefined}
                className={activeCategory === f.key ? 'chip chip-on' : 'chip'}>{f.label}</Link>
            ))}
          </div>
          <form role="search" onSubmit={submitSearch} className="flex w-full flex-row items-center gap-2 lg:w-auto lg:shrink-0">
            <label htmlFor="download-search" className="sr-only font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)] sm:not-sr-only">
              {t('download.searchSubmit')}
            </label>
            <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
              <MagnifyingGlass size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-zinc-500" />
              <input key={searchQuery} id="download-search" type="search" name="q" defaultValue={searchQuery} placeholder={t('download.searchPlaceholder')}
                className="min-h-11 w-full rounded-full border border-[var(--border)] bg-white py-2.5 ps-10 pe-4 text-body-sm text-ink placeholder:text-zinc-500 transition-colors hover:border-ink" />
            </div>
            <button type="submit" className="btn-primary shrink-0 rounded-full" aria-label={t('download.searchSubmit')}>{t('download.searchSubmit')}</button>
          </form>
        </div>
      </section>

      {/* Grid — 2-col zig-zag */}
      <section className="bg-white py-section-list">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          {filteredResources.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {filteredResources.map(item => (
                <div key={item.id} className="group overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-white transition-[border-color,box-shadow] duration-300 hover:border-accent hover:shadow-[var(--shadow-md)]">
                  <div className="flex flex-col sm:flex-row">
                    {item.thumbnail ? (
                      <div className="relative h-48 w-full shrink-0 overflow-hidden bg-[var(--surface)] sm:h-auto sm:w-52">
                        <Image src={item.thumbnail} alt={t(item.titleKey)} fill className="object-contain" sizes="208px" quality={85} loading="lazy" />
                        {item.isVideo && (
                          <div className="absolute inset-0 flex items-center justify-center">
                            {/* 播放热区是按钮。div+onClick 不进 Tab，也没有按钮角色。
                                可访问名与旁边的预览按钮同一文案键。弹层焦点陷阱不在这里改。 */}
                            <button
                              type="button"
                              aria-label={t('download.preview')}
                              onClick={() => setPreviewVideo(videoSrc(item.id))}
                              className="w-12 h-12 border-0 p-0 bg-white/90 rounded-full flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform cursor-pointer">
                              <svg className="w-5 h-5 text-zinc-900 ms-0.5" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" /></svg>
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex h-48 w-full shrink-0 items-center justify-center bg-[var(--surface)] px-6 sm:w-52">
                        <span className="text-center font-display text-h4 font-semibold text-ink">{t(item.titleKey)}</span>
                      </div>
                    )}
                    <div className="flex flex-col justify-center p-5 flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="font-display text-caption font-semibold uppercase tracking-[0.08em] text-accent">{t(`download.categories.${item.category}`)}</span>
                        {item.fileFormat && <span className="text-caption text-zinc-500">{item.fileFormat}</span>}
                        {item.fileSize && <span className="text-caption text-zinc-500">{item.fileSize}</span>}
                      </div>
                      <h3 className="mb-1 text-h4 text-ink">{t(item.titleKey)}</h3>
                      <p className="text-sm text-zinc-500 leading-relaxed line-clamp-2 mb-4">{t(item.descKey)}</p>
                      <div>
                        {item.isVideo ? (
                          <button onClick={() => setPreviewVideo(videoSrc(item.id))}
                            className="btn-secondary">
                            <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" /></svg>
                            {t('download.preview')}
                          </button>
                        ) : (
                          <button onClick={() => handleDownload(item)}
                            className="btn-primary">
                            <Download size={16} />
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
              <DocumentDuplicate size={64} className="text-zinc-200 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-zinc-700 mb-2">{t('download.noResults')}</h3>
              <Link href="/download" className="cursor-pointer font-medium text-ink hover:underline">{t('download.viewAllResources')}</Link>
            </div>
          )}
        </div>
      </section>

      {/* Product Links */}
      {/* OP-54②：取数失败给出可见提示（此前静默无反馈） */}
      {fetchError && (
        <section className="py-10 bg-zinc-50">
          <div className="max-w-7xl mx-auto px-6 lg:px-8">
            <p role="alert" className="p-4 bg-[var(--warning-soft)] border border-[color-mix(in_srgb,var(--warning)_30%,transparent)] text-[var(--warning)] text-sm rounded-2xl">
              {t('download.seriesLoadFailed')}
            </p>
          </div>
        </section>
      )}
      {productSeries.length > 0 && (
        <section className="py-16 bg-zinc-50">
          <div className="max-w-7xl mx-auto px-6 lg:px-8">
            <div className="mb-8">
              <span aria-hidden="true" className="mb-3 block h-[3px] w-9 rounded-full bg-accent" />
              <p className="mb-2 text-caption font-medium uppercase tracking-[0.2em] text-zinc-500">{t('download.productResources')}</p>
              <h2 className="text-h2 text-ink">{t('download.browseProducts', { count: productCount })}</h2>
            </div>
            {/* 按系列列出入口：每个系列链到该系列的落地页（独立路径 + 自己的 metadata）。
                此前这里是一排都指向 `/products`（未筛选）的按钮——点了"1条形"却落到全部产品，
                等于这个区块没起作用。链接键优先 slug（`/series/one-bar`），旧数据没 slug 才回退中文名；
                显示名按当前语言取（seriesDisplayName），与 /products 的筛选条同一口径。
                资料（PDF）本身没法按系列拆：catalogs 下只有整本目录与一份衣柜配件目录，
                后者不对应任何系列——所以系列在这里是"产品入口"，不是"目录分册"。 */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" data-backtotop-avoid>
              {productSeries.map(s => (
                <Link
                  key={s.id}
                  href={`/series/${encodeURIComponent(seriesKeyFromGroup(s))}`}
                  className="group flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-white px-5 py-4 transition-colors hover:border-accent">
                  <span className="text-body-sm font-medium text-ink">{seriesDisplayName(s, lang)}</span>
                  <ArrowRight size={16} className="shrink-0 text-accent-deep transition-transform group-hover:translate-x-0.5" />
                </Link>
              ))}
            </div>
            <div className="mt-8">
              <Link href="/products" className="btn-primary">{t('download.viewAllProducts')}</Link>
            </div>
          </div>
        </section>
      )}

      {/* CTA */}
      <CtaBand title={t('download.contactForMore')} subtitle={t('download.contactCTA')}>
        {/* subject 此前是硬编码中文 '定制资料请求'：其余 9 种语言的访客点进来，
            联系表单里会看到一句中文主题。改走语言包，并用 type=custom 显式声明类型。 */}
        <Link href={`/contact?type=custom&subject=${encodeURIComponent(t('contact.subjects.custom'))}`} className="btn-secondary w-full sm:w-auto">{t('download.requestCustom')} <ArrowRight size={16} /></Link>
      </CtaBand>

      {/* Modals */}
      {/* KV-28：按资源地址做 key —— 关闭/换资源都会重挂，避免第二次下载直接沿用上次的成功态。 */}
      <EmailCaptureModal
        key={emailCapture?.url ?? 'closed'}
        isOpen={emailCapture !== null}
        resourceName={emailCapture?.name || ''}
        downloadUrl={emailCapture?.url || ''}
        onClose={() => setEmailCapture(null)}
      />
      {previewVideo && (
        <div
          ref={previewDialogRef}
          tabIndex={-1}
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[60] p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t(previewTitleKey(previewVideo))}
          onClick={() => setPreviewVideo(null)}>
          <div className="relative max-w-4xl w-full bg-black rounded-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setPreviewVideo(null)}
              aria-label={t('download.closePreview')}
              className="absolute top-4 end-4 w-10 h-10 bg-black/50 rounded-full flex items-center justify-center text-white hover:bg-black/70 transition-colors cursor-pointer z-10">
              <XMark size={20} />
            </button>
            <video src={previewVideo} aria-label={t(previewTitleKey(previewVideo))} controls autoPlay className="w-full max-h-[80vh]" />
          </div>
        </div>
      )}
    </div>
  );
}
