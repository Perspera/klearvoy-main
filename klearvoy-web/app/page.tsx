'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useTranslation } from 'react-i18next';
import { motion, useReducedMotion } from 'framer-motion';
import ProductShowcase from '../components/home/ProductShowcase';

const videoList = [
  { key: 'factoryOverview', src: '/assets/videos/factory-overview.mp4' },
  { key: 'productionLine', src: '/assets/videos/factory-production-line.mp4' },
  { key: 'factoryShowcase', src: '/assets/videos/factory-showcase-20260422.mp4' },
];

const HomePage: React.FC = () => {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const [activeVideo, setActiveVideo] = React.useState(0);
  const [isPlaying, setIsPlaying] = React.useState(false);
  const [currentTime, setCurrentTime] = React.useState(0);
  const [duration, setDuration] = React.useState(0);
  const [progress, setProgress] = React.useState(0);

  const switchVideo = (index: number) => {
    setActiveVideo(index);
    setIsPlaying(false);
  };

  /**
   * 重新加载当前媒体源。
   * src 挂在 <video> 自身的 src 属性上（不是 <source> 子节点）：React 修改 <source> 的 src
   * 不会触发资源选择算法，只有调用 load() 或修改媒体元素自身的 src 才会 —— 原先在 setState
   * 之后同步调用 load()，此时 DOM 还没更新，等于重新加载了旧视频，切换列表看起来生效但画面不变。
   */
  React.useEffect(() => {
    videoRef.current?.load();
  }, [activeVideo]);

  const handlePlayPause = () => {
    if (!videoRef.current) return;
    if (videoRef.current.paused) { videoRef.current.play(); setIsPlaying(true); }
    else { videoRef.current.pause(); setIsPlaying(false); }
  };

  const handleTimeUpdate = () => {
    if (videoRef.current) { setCurrentTime(videoRef.current.currentTime); setProgress((videoRef.current.currentTime / (videoRef.current.duration || 1)) * 100); }
  };

  const handleLoadedMetadata = () => {
    if (videoRef.current) setDuration(videoRef.current.duration);
  };

  /**
   * 定位到指定时间，并同步 UI 状态。
   * 注意：暂停状态下不会持续触发 timeupdate，因此不能只改 el.currentTime ——
   * 否则键盘/点击定位后进度条宽度与 aria-valuenow 会停在旧值。
   */
  const seekTo = (time: number) => {
    const el = videoRef.current;
    if (!el || !Number.isFinite(el.duration)) return;
    const clamped = Math.min(Math.max(time, 0), el.duration);
    el.currentTime = clamped;
    setCurrentTime(clamped);
    setProgress((clamped / (el.duration || 1)) * 100);
  };

  const handleProgressClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = videoRef.current;
    if (!el) return;
    const rect = e.currentTarget.getBoundingClientRect();
    seekTo(((e.clientX - rect.left) / rect.width) * el.duration);
  };

  const seekBy = (delta: number) => {
    const el = videoRef.current;
    if (!el) return;
    seekTo(el.currentTime + delta);
  };

  /** 自定义控制条没有原生 controls，键盘可达性必须自己实现。 */
  const handleProgressKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const el = videoRef.current;
    if (!el) return;
    if (e.key === 'Home') { e.preventDefault(); seekTo(0); return; }
    if (e.key === 'End') { e.preventDefault(); seekTo(el.duration); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); seekBy(5); return; }
    if (e.key === 'ArrowLeft') { e.preventDefault(); seekBy(-5); }
  };

  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  /**
   * 统计项：key 对应 i18n 的 home.statistics.*，10 种语言全部有翻译。
   * 这是全页的签名元素 —— 深色底上的黄铜数字，像一块工厂铭牌。
   */
  const stats = [
    { key: 'years', label: t('home.statistics.years'), value: t('home.statistics.yearsValue') },
    { key: 'countries', label: t('home.statistics.countries'), value: t('home.statistics.countriesValue') },
    { key: 'clients', label: t('home.statistics.clients'), value: t('home.statistics.clientsValue') },
    { key: 'products', label: t('home.statistics.products'), value: t('home.statistics.productsValue') },
  ];

  return (
    <div className="min-h-screen bg-white">
      {/* ===== Hero — Left-aligned, asymmetric (taste-skill: NO centered hero) ===== */}
      <section className="relative min-h-[100dvh] flex flex-col justify-center bg-zinc-950 overflow-hidden">
        <div className="absolute inset-0">
          <Image src="/assets/images/hero/home-banner-bg.png" alt="Klearvoy" fill className="object-cover opacity-60" preload sizes="100vw" quality={90} />
          <div className="absolute inset-0 bg-gradient-to-r from-zinc-950 via-zinc-950/80 to-zinc-950/30" />
        </div>
        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 w-full py-24">
          <div className="max-w-2xl">
            <motion.div data-reveal initial={reduceMotion ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={reduceMotion ? { duration: 0 } : { duration: 0.6, ease: [0.16, 1, 0.3, 1] }}>
              {/* 黄铜刻度线：全页 eyebrow 体系的起点 */}
              <span aria-hidden="true" className="block h-[3px] w-12 bg-accent mb-8" />
              <h1 className="text-5xl md:text-6xl lg:text-7xl font-semibold text-white tracking-tight leading-none mb-6">{t('home.heroTitle')}</h1>
              <p className="text-lg text-zinc-400 leading-relaxed mb-10 max-w-lg">{t('home.heroSubtitle')}</p>
              <div className="flex gap-4">
                <Link href="/products" className="bg-white text-zinc-900 px-8 py-4 text-sm font-semibold tracking-wide rounded-2xl hover:bg-zinc-100 transition-all active:scale-[0.98] inline-flex items-center gap-2">
                  {t('home.exploreProducts')}
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                </Link>
                <Link href="/contact" className="border border-zinc-600 text-white px-8 py-4 text-sm font-semibold tracking-wide rounded-2xl hover:bg-white/5 transition-all">
                  {t('home.contactUs')}
                </Link>
              </div>
            </motion.div>
          </div>
        </div>

        {/* ===== Stats — 黄铜铭牌（signature）：挂在 hero 底部，避免另起一节的暗色重复 ===== */}
        <div className="relative z-10 w-full mt-auto">
          <div className="border-t border-white/10">
            <dl className="max-w-7xl mx-auto px-6 lg:px-8 py-8 grid grid-cols-2 lg:grid-cols-4">
              {stats.map((s, i) => {
                // 移动端 2×2：列 2 加左边框，行 2 加上边框；桌面 4 列：列 2/3/4 加左边框。
                const secondCol = i % 2 === 1 ? 'pl-6 border-l border-white/10' : '';
                const secondRow = i >= 2 ? 'pt-6 border-t border-white/10 lg:pt-0 lg:border-t-0' : '';
                const desktopCol = i >= 2 ? 'lg:pl-6 lg:border-l lg:border-white/10' : '';
                return (
                  <div key={s.key} className={`${secondCol} ${secondRow} ${desktopCol}`}>
                    <dt className="text-[11px] font-medium uppercase tracking-[0.25em] text-zinc-400">{s.label}</dt>
                    <dd className="mt-2 font-mono text-3xl lg:text-4xl font-semibold tabular-nums text-accent">{s.value}</dd>
                  </div>
                );
              })}
            </dl>
          </div>
        </div>
      </section>

      {/* ===== About — Split layout (taste-skill: asymmetric) ===== */}
      <section className="py-32 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-16 items-center">
            <div className="lg:col-span-3 relative">
              <div className="absolute -top-4 -left-4 w-full h-full border border-zinc-200 rounded-2xl" />
              <div className="relative h-[480px] rounded-2xl overflow-hidden">
                {/* 原用 production-equipment-reference.png：它只有 618px 宽、且是竖版 618x1154，
                    放进这个约 704x480 的横版盒会 1.14 倍放大并丢掉约 64% 的画面高度。
                    改用同目录的横版 engineering-solution-scene.png（1210x678，缩到 0.71 倍），
                    在现有资产里这是与"生产/工程"文案最匹配且分辨率足够的一张。 */}
                <Image src="/assets/images/products/engineering-solution-scene.png" alt="Production" fill className="object-cover" sizes="(min-width: 1024px) 704px, 100vw" quality={85} loading="lazy" />
              </div>
            </div>
            <div className="lg:col-span-2">
              <p className="flex items-center gap-3 text-xs font-medium uppercase tracking-[0.2em] text-zinc-500 mb-4">
                <span aria-hidden="true" className="inline-block h-px w-8 bg-accent" />
                {t('nav.about')}
              </p>
              <h2 className="text-3xl md:text-4xl font-semibold tracking-tight text-zinc-900 mb-6">{t('home.aboutTitle')}</h2>
              <p className="text-zinc-500 leading-relaxed mb-4">{t('home.aboutDescription1')}</p>
              <p className="text-zinc-500 leading-relaxed mb-8">{t('home.aboutDescription2')}</p>
              <ul className="grid grid-cols-2 gap-4 mb-10">
                <li className="border border-zinc-200 rounded-xl p-5">
                  <span className="block text-sm font-semibold text-zinc-900 mb-1">{t('home.aboutQuality')}</span>
                  <span className="block text-sm text-zinc-500">{t('home.aboutQualityDesc')}</span>
                </li>
                <li className="border border-zinc-200 rounded-xl p-5">
                  <span className="block text-sm font-semibold text-zinc-900 mb-1">{t('home.aboutInnovation')}</span>
                  <span className="block text-sm text-zinc-500">{t('home.aboutInnovationDesc')}</span>
                </li>
              </ul>
              <Link href="/about" className="inline-flex items-center text-sm font-semibold text-zinc-900 hover:text-zinc-600 transition-colors gap-1 group">
                {t('home.learnMore')}
                <svg className="w-4 h-4 group-hover:translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ===== Products — Zig-zag asymmetric (taste-skill: NO 3-column grid) ===== */}
      <section className="py-32 bg-zinc-50">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="mb-16 flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl">
              <p className="flex items-center gap-3 text-xs font-medium uppercase tracking-[0.2em] text-zinc-500 mb-3">
                <span aria-hidden="true" className="inline-block h-px w-8 bg-accent" />
                {t('nav.products')}
              </p>
              <h2 className="text-3xl md:text-4xl font-semibold tracking-tight text-zinc-900 mb-4">{t('home.featuredProducts')}</h2>
              <p className="text-zinc-500 leading-relaxed">{t('home.featuredProductsDesc')}</p>
            </div>
            <Link href="/products" className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-900 hover:text-zinc-600 transition-colors group shrink-0">
              {t('home.viewAll')}
              <svg className="w-4 h-4 group-hover:translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
            </Link>
          </div>
          <ProductShowcase />
        </div>
      </section>

      {/* ===== Video ===== */}
      <section className="py-32 bg-zinc-950 relative overflow-hidden">
        <div className="max-w-[1200px] mx-auto px-6 lg:px-8 relative z-10">
          <p className="flex items-center gap-3 text-xs font-medium uppercase tracking-[0.2em] text-zinc-400 mb-3">
            <span aria-hidden="true" className="inline-block h-px w-8 bg-accent" />
            {t('home.factoryVideo.label')}
          </p>
          <h2 className="text-3xl md:text-4xl font-semibold tracking-tight text-white mb-4">{t('home.factoryVideo.title')}</h2>
          <p className="text-zinc-400 leading-relaxed mb-8 max-w-2xl">{t('home.factoryVideo.description')}</p>

          {/* Video — full width。src 必须在 <video> 上（见 switchVideo 注释）。
              preload 保持 metadata：实测 preload="none" 时浏览器在首次 play 之前拿不到 duration，
              自定义进度条会停在 0:00/0:00 且拖动/键盘定位全部无效 —— 那是把性能优化做成了功能回归。
              视频体积（22~24MB、且 moov 在文件尾部导致无 faststart）需要在资产侧重新编码解决。
              已知缺口：工厂视频有音轨但无字幕轨（WCAG 1.2.2），补 captions 需要字幕稿 + .vtt 资产。 */}
          <div className="rounded-2xl overflow-hidden bg-black mb-4">
            <video ref={videoRef} src={videoList[activeVideo].src} aria-label={t('home.factoryVideo.title')} className="w-full aspect-video object-contain" poster="/assets/images/company/production-equipment-reference.png" preload="metadata" playsInline onTimeUpdate={handleTimeUpdate} onLoadedMetadata={handleLoadedMetadata} onEnded={() => setIsPlaying(false)} onClick={handlePlayPause}>
              {t('home.factoryVideo.browserFallback')}
            </video>
          </div>

          {/* Progress bar — matches video width */}
          <div className="flex items-center gap-3">
            <button onClick={handlePlayPause} aria-label={isPlaying ? t('home.factoryVideo.pauseVideo') : t('home.factoryVideo.watchVideo')} className="w-8 h-8 flex items-center justify-center bg-white/10 hover:bg-white/20 rounded-full transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
              <svg aria-hidden="true" className="w-3.5 h-3.5 text-white" fill="currentColor" viewBox="0 0 20 20">{isPlaying ? <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zM7 8a1 1 0 012 0v4a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v4a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" /> : <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" />}</svg>
            </button>
            <span className="text-white/60 text-xs font-mono w-10 text-right shrink-0">{fmt(currentTime)}</span>
            <div role="slider" tabIndex={0} aria-label={t('home.factoryVideo.title')} aria-valuemin={0} aria-valuemax={Math.round(Number.isFinite(duration) ? duration : 0)} aria-valuenow={Math.round(currentTime)} aria-valuetext={fmt(currentTime)} className="flex-1 h-1 bg-white/10 rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70" onClick={handleProgressClick} onKeyDown={handleProgressKeyDown}>
              <div className="h-full bg-white/60 rounded-full" style={{ width: `${progress}%` }} />
            </div>
            <span className="text-white/60 text-xs font-mono w-10 shrink-0">{fmt(duration)}</span>
          </div>

          {/* Playlist */}
          <div className="flex gap-3 mt-6">
            {videoList.map((v, i) => (
              <button key={v.key} onClick={() => switchVideo(i)}
                className={`flex items-center gap-2 text-left px-4 py-2.5 rounded-xl transition-colors cursor-pointer text-sm ${activeVideo === i ? 'bg-white/10 border border-white/20' : 'border border-transparent hover:bg-white/5'}`}>
                <span className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${activeVideo === i ? 'bg-white text-zinc-900' : 'bg-white/10 text-white/60'}`}>
                  <svg className="w-3 h-3 ml-0.5" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" /></svg>
                </span>
                <span className={`font-medium ${activeVideo === i ? 'text-white' : 'text-white/70'}`}>{t(`download.videos.${v.key}`)}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* ===== CTA ===== */}
      <section className="py-32 bg-white">
        <div className="max-w-2xl mx-auto px-6 lg:px-8 text-center">
          <p className="flex items-center justify-center gap-3 text-xs font-medium uppercase tracking-[0.2em] text-zinc-500 mb-4">
            <span aria-hidden="true" className="inline-block h-px w-8 bg-accent" />
            {t('home.contactCTA.tagline')}
            <span aria-hidden="true" className="inline-block h-px w-8 bg-accent" />
          </p>
          <h2 className="text-3xl md:text-4xl font-semibold tracking-tight text-zinc-900 mb-4">{t('home.contactCTA.title')}</h2>
          <p className="text-zinc-500 leading-relaxed mb-8">{t('home.contactCTA.subtitle')}</p>
          <div className="flex gap-4 justify-center">
            <Link href="/contact" className="bg-zinc-900 text-white px-8 py-4 text-sm font-semibold rounded-2xl hover:bg-zinc-800 transition-all active:scale-[0.98] inline-flex items-center gap-2">
              {t('home.contactCTA.button')}
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
            </Link>
            <Link href="/download" className="border border-zinc-200 text-zinc-900 px-8 py-4 text-sm font-semibold rounded-2xl hover:bg-zinc-50 transition-all">{t('home.downloadCatalog')}</Link>
          </div>
        </div>
      </section>
    </div>
  );
};

export default HomePage;
