'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import LazyLoad from '../components/LazyLoad';

const productCategories = [
  { id: 'wardrobe', image: '/assets/images/products/wardrobe-handle-butterfly.png', category: 'wardrobe' },
  { id: 'board', image: '/assets/images/products/premium-board-materials.png', category: 'board' },
  { id: 'engineering', image: '/assets/images/products/engineering-solution-scene.png', category: 'engineering' },
  { id: 'handle', image: '/assets/images/products/wardrobe-handle-butterfly.png', category: 'handle' },
  { id: 'hinge', image: '/assets/images/products/premium-board-materials.png', category: 'hinge' },
  { id: 'slide', image: '/assets/images/products/engineering-solution-scene.png', category: 'slide' },
];

const videoList = [
  { key: 'factoryOverview', src: '/assets/videos/factory-overview.mp4' },
  { key: 'productionLine', src: '/assets/videos/factory-production-line.mp4' },
  { key: 'factoryShowcase', src: '/assets/videos/factory-showcase-20260422.mp4' },
];

const HomePage: React.FC = () => {
  const { t } = useTranslation();
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const [activeVideo, setActiveVideo] = React.useState(0);
  const [isPlaying, setIsPlaying] = React.useState(false);
  const [currentTime, setCurrentTime] = React.useState(0);
  const [duration, setDuration] = React.useState(0);
  const [progress, setProgress] = React.useState(0);

  const switchVideo = (index: number) => {
    setActiveVideo(index); setIsPlaying(false);
    if (videoRef.current) videoRef.current.load();
  };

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

  const handleProgressClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (videoRef.current) {
      const rect = e.currentTarget.getBoundingClientRect();
      videoRef.current.currentTime = ((e.clientX - rect.left) / rect.width) * videoRef.current.duration;
    }
  };

  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  return (
    <div className="min-h-screen bg-white">
      {/* ===== Hero — Left-aligned, asymmetric (taste-skill: NO centered hero) ===== */}
      <section className="relative min-h-[100dvh] flex items-center bg-zinc-950 overflow-hidden">
        <div className="absolute inset-0">
          <Image src="/assets/images/hero/home-banner-bg.png" alt="Klearvoy" fill className="object-cover opacity-60" priority sizes="100vw" quality={90} />
          <div className="absolute inset-0 bg-gradient-to-r from-zinc-950 via-zinc-950/80 to-zinc-950/30" />
        </div>
        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 w-full py-24">
          <div className="max-w-2xl">
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}>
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
      </section>

      {/* ===== About — Split layout (taste-skill: asymmetric) ===== */}
      <section className="py-32 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-16 items-center">
            <div className="lg:col-span-3 relative">
              <div className="absolute -top-4 -left-4 w-full h-full border border-zinc-200 rounded-2xl" />
              <div className="relative h-[480px] rounded-2xl overflow-hidden">
                <Image src="/assets/images/company/production-equipment-reference.png" alt="Production" fill className="object-cover" sizes="60vw" quality={85} loading="lazy" />
              </div>
            </div>
            <div className="lg:col-span-2">
              <p className="text-xs font-medium uppercase tracking-[0.2em] text-zinc-400 mb-4">{t('nav.about')}</p>
              <h2 className="text-3xl md:text-4xl font-semibold tracking-tight text-zinc-900 mb-6">{t('home.aboutTitle')}</h2>
              <p className="text-zinc-500 leading-relaxed mb-4">{t('home.aboutDescription1')}</p>
              <p className="text-zinc-500 leading-relaxed mb-8">{t('home.aboutDescription2')}</p>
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
          <div className="mb-16">
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-zinc-400 mb-3">{t('nav.products')}</p>
            <h2 className="text-3xl md:text-4xl font-semibold tracking-tight text-zinc-900">{t('home.featuredProducts')}</h2>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {productCategories.map((product, i) => (
              <LazyLoad key={product.id}>
                <motion.div
                  initial={{ opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: '-40px' }}
                  transition={{ delay: i * 0.06, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}>
                  <Link href={`/products?category=${product.category}`}
                    className="group flex flex-col sm:flex-row gap-6 bg-white rounded-2xl border border-zinc-100 p-4 hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.08)] transition-all duration-300">
                    <div className="sm:w-48 h-48 sm:h-auto shrink-0 rounded-xl overflow-hidden bg-zinc-100">
                      <Image src={product.image} alt={t(`productCategories.${product.id}.title`)} width={200} height={200} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" sizes="200px" quality={85} loading="lazy" />
                    </div>
                    <div className="flex flex-col justify-center py-2">
                      <h3 className="text-lg font-semibold text-zinc-900 mb-1">{t(`productCategories.${product.id}.title`)}</h3>
                      <p className="text-sm text-zinc-400 mb-2">{t(`productCategories.${product.id}.subtitle`)}</p>
                      <p className="text-sm text-zinc-500 leading-relaxed line-clamp-2">{t(`productCategories.${product.id}.description`)}</p>
                      <span className="inline-flex items-center text-sm font-medium text-zinc-900 mt-3 group-hover:underline">{t('home.viewDetails')} &rarr;</span>
                    </div>
                  </Link>
                </motion.div>
              </LazyLoad>
            ))}
          </div>
        </div>
      </section>

      {/* ===== Video ===== */}
      <section className="py-32 bg-zinc-950 relative overflow-hidden">
        <div className="max-w-[1200px] mx-auto px-6 lg:px-8 relative z-10">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-zinc-500 mb-3">{t('home.factoryVideo.label')}</p>
          <h2 className="text-3xl md:text-4xl font-semibold tracking-tight text-white mb-4">{t('home.factoryVideo.title')}</h2>
          <p className="text-zinc-400 leading-relaxed mb-8 max-w-2xl">{t('home.factoryVideo.description')}</p>

          {/* Video — full width */}
          <div className="rounded-2xl overflow-hidden bg-black mb-4">
            <video ref={videoRef} className="w-full aspect-video object-contain" poster="/assets/images/company/production-equipment-reference.png" preload="metadata" playsInline onTimeUpdate={handleTimeUpdate} onLoadedMetadata={handleLoadedMetadata} onEnded={() => setIsPlaying(false)} onClick={handlePlayPause}>
              <source src={videoList[activeVideo].src} type="video/mp4" />{t('home.factoryVideo.browserFallback')}
            </video>
          </div>

          {/* Progress bar — matches video width */}
          <div className="flex items-center gap-3">
            <button onClick={handlePlayPause} className="w-8 h-8 flex items-center justify-center bg-white/10 hover:bg-white/20 rounded-full transition-colors cursor-pointer shrink-0">
              <svg className="w-3.5 h-3.5 text-white" fill="currentColor" viewBox="0 0 20 20">{isPlaying ? <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zM7 8a1 1 0 012 0v4a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v4a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" /> : <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" />}</svg>
            </button>
            <span className="text-white/60 text-xs font-mono w-10 text-right shrink-0">{fmt(currentTime)}</span>
            <div className="flex-1 h-1 bg-white/10 rounded-full cursor-pointer" onClick={handleProgressClick}>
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
