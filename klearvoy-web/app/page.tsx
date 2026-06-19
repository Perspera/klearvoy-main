'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useTranslation } from 'react-i18next';
import LazyLoad from '../components/LazyLoad';

// TODO: 替换为 OSS 产品分类图片
const productCategories = [
  {
    id: 'wardrobe',
    image: '/assets/images/products/wardrobe-handle-butterfly.png',
    category: 'wardrobe',
  },
  {
    id: 'board',
    image: '/assets/images/products/premium-board-materials.png',
    category: 'board',
  },
  {
    id: 'engineering',
    image: '/assets/images/products/engineering-solution-scene.png',
    category: 'engineering',
  },
  {
    id: 'handle',
    image: '/assets/images/products/wardrobe-handle-butterfly.png',
    category: 'handle',
  },
  {
    id: 'hinge',
    image: '/assets/images/products/premium-board-materials.png',
    category: 'hinge',
  },
  {
    id: 'slide',
    image: '/assets/images/products/engineering-solution-scene.png',
    category: 'slide',
  },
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
    setActiveVideo(index);
    setIsPlaying(false);
    if (videoRef.current) {
      videoRef.current.load();
    }
  };

  const handlePlayPause = () => {
    if (videoRef.current) {
      if (videoRef.current.paused) {
        videoRef.current.play();
        setIsPlaying(true);
      } else {
        videoRef.current.pause();
        setIsPlaying(false);
      }
    }
  };

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime);
      setProgress((videoRef.current.currentTime / videoRef.current.duration) * 100);
    }
  };

  const handleLoadedMetadata = () => {
    if (videoRef.current) {
      setDuration(videoRef.current.duration);
    }
  };

  const handleProgressClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (videoRef.current) {
      const rect = e.currentTarget.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const percentage = clickX / rect.width;
      videoRef.current.currentTime = percentage * videoRef.current.duration;
    }
  };

  const handleVideoEnded = () => {
    setIsPlaying(false);
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Hero Section - Modern Hero with Dynamic Effects */}
      <section className="relative min-h-[85vh] flex items-center overflow-hidden">
        <div className="absolute inset-0">
          <Image
            src="/assets/images/hero/home-banner-bg.png"
            alt="Klearvoy Hardware Furniture"
            fill
            className="object-cover"
            priority
            sizes="100vw"
            quality={90}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/50 to-black/30"></div>
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent"></div>
        </div>
        
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-accent/10 rounded-full blur-3xl animate-pulse"></div>
        <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-accent/5 rounded-full blur-3xl" style={{ animationName: 'pulse', animationDuration: '2s', animationTimingFunction: 'cubic-bezier(0.4, 0, 0.6, 1)', animationIterationCount: 'infinite', animationDelay: '1s' }}></div>

        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 w-full pt-24">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 bg-white/10 backdrop-blur-sm border border-white/20 rounded-full px-4 py-2 mb-8">
              <span className="w-2 h-2 bg-accent rounded-full animate-pulse"></span>
              <span className="text-sm text-white/90 tracking-wider">Professional Hardware Solutions</span>
            </div>
            
            <h1 className="text-5xl md:text-6xl lg:text-7xl xl:text-8xl font-heading font-bold text-white mb-6 leading-tight">
              {t('home.heroTitle')}
            </h1>
            <p className="text-lg md:text-xl text-gray-200 mb-12 leading-relaxed max-w-xl">
              {t('home.heroSubtitle')}
            </p>
            
            <div className="flex flex-col sm:flex-row gap-4">
              <Link
                href="/products"
                className="group relative bg-accent text-white px-10 py-4 text-sm font-semibold tracking-wider hover:bg-accent-dark transition-all duration-300 cursor-pointer text-center rounded-full overflow-hidden"
              >
                <span className="relative z-10">{t('home.exploreProducts')}</span>
                <div className="absolute inset-0 bg-gradient-to-r from-accent-dark to-accent opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
              </Link>
              <Link
                href="/contact"
                className="group border-2 border-white/30 text-white px-10 py-4 text-sm font-semibold tracking-wider hover:bg-white/10 hover:border-white/50 transition-all duration-300 cursor-pointer text-center rounded-full backdrop-blur-sm"
              >
                {t('home.contactUs')}
              </Link>
            </div>

            <div className="absolute bottom-10 left-1/2 -translate-x-1/2 animate-bounce">
              <svg className="w-6 h-6 text-white/60" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
              </svg>
            </div>
          </div>
        </div>
      </section>

      {/* About Section - Modern Split Layout */}
      <section className="py-28 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
            <div className="relative">
              <div className="absolute -top-6 -left-6 w-full h-full bg-accent/10 rounded-2xl"></div>
              <div className="relative h-[500px] rounded-2xl overflow-hidden shadow-2xl">
                <Image
                  src="/assets/images/company/production-equipment-reference.png"
                  alt="Klearvoy Production"
                  fill
                  className="object-cover"
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  quality={85}
                  loading="lazy"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/30 to-transparent"></div>
              </div>
            </div>
            <div className="lg:pl-8">
              <span className="inline-block text-sm tracking-widest text-accent-dark mb-4 uppercase">{t('nav.about').toUpperCase()}</span>
              <h2 className="text-4xl md:text-5xl font-heading font-bold text-primary mb-8 leading-tight">
                {t('home.aboutTitle')}
              </h2>
              <p className="text-secondary text-lg leading-relaxed mb-6">
                {t('home.aboutDescription1')}
              </p>
              <p className="text-secondary text-lg leading-relaxed mb-10">
                {t('home.aboutDescription2')}
              </p>
              <Link
                href="/about"
                className="inline-flex items-center text-sm font-semibold tracking-wider text-primary hover:text-accent-dark transition-all duration-300 cursor-pointer group"
              >
                {t('home.learnMore')}
                <svg className="ml-2 w-5 h-5 group-hover:translate-x-2 transition-transform duration-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" />
                </svg>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Products Section - Modern Grid Showcase */}
      <section className="py-28 bg-gradient-to-b from-gray-50 to-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="text-center mb-16">
            <span className="inline-block text-sm tracking-widest text-accent-dark mb-4 uppercase">{t('nav.products').toUpperCase()}</span>
            <h2 className="text-4xl md:text-5xl font-heading font-bold text-primary mb-4">{t('home.featuredProducts')}</h2>
            <p className="text-secondary text-lg max-w-2xl mx-auto">{t('home.featuredProductsDesc')}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {productCategories.map((product) => (
              <LazyLoad key={product.id}>
                <Link
                  href={`/products?category=${product.category}`}
                  className="group block bg-white rounded-2xl overflow-hidden shadow-sm hover:shadow-lg transition-shadow duration-300 border border-gray-100"
                >
                  <div className="relative h-64 overflow-hidden bg-gray-50">
                    <Image
                      src={product.image}
                      alt={t(`productCategories.${product.id}.title`)}
                      fill
                      className="object-cover group-hover:scale-105 transition-transform duration-500"
                      sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                      quality={85}
                      loading="lazy"
                    />
                  </div>
                  <div className="p-6">
                    <h3 className="text-xl font-heading font-semibold text-primary mb-2">
                      {t(`productCategories.${product.id}.title`)}
                    </h3>
                    <p className="text-accent-dark text-sm font-medium mb-3">
                      {t(`productCategories.${product.id}.subtitle`)}
                    </p>
                    <p className="text-secondary text-sm leading-relaxed mb-5 line-clamp-3">
                      {t(`productCategories.${product.id}.description`)}
                    </p>
                    <span className="inline-flex items-center text-sm font-medium text-accent-dark group-hover:text-accent transition-colors">
                      {t('home.viewDetails')} →
                    </span>
                  </div>
                </Link>
              </LazyLoad>
            ))}
          </div>

          <div className="text-center mt-16">
            <Link
              href="/products"
              className="inline-flex items-center bg-primary text-white px-12 py-4 text-sm font-semibold tracking-wider hover:bg-secondary transition-all duration-300 cursor-pointer rounded-full hover:shadow-lg hover:shadow-primary/25 group"
            >
              {t('home.viewAll')}
              <svg className="ml-2 w-4 h-4 group-hover:translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" />
              </svg>
            </Link>
          </div>
        </div>
      </section>

      {/* Video Showcase Section */}
      <section className="py-28 bg-primary relative overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-full">
          <div className="absolute top-1/4 right-0 w-[600px] h-[600px] bg-accent/10 rounded-full blur-3xl"></div>
          <div className="absolute bottom-0 left-1/4 w-[400px] h-[400px] bg-accent/5 rounded-full blur-3xl"></div>
        </div>
        <div className="max-w-7xl mx-auto px-6 lg:px-8 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
            <div>
              <span className="inline-block text-sm tracking-widest text-accent mb-4 uppercase">{t('home.factoryVideo.label')}</span>
              <h2 className="text-4xl md:text-5xl font-heading font-bold text-white mb-6">
                {t('home.factoryVideo.title')}
              </h2>
              <p className="text-gray-300 text-lg leading-relaxed mb-8">
                {t('home.factoryVideo.description')}
              </p>

              {/* Video playlist */}
              <div className="space-y-3 mb-6">
                {videoList.map((video, i) => (
                  <button
                    key={video.key}
                    onClick={() => switchVideo(i)}
                    className={`w-full flex items-center gap-3 text-left px-4 py-3 rounded-xl transition-colors cursor-pointer ${
                      activeVideo === i
                        ? 'bg-accent/20 border border-accent/40'
                        : 'bg-white/5 border border-white/10 hover:bg-white/10'
                    }`}
                  >
                    <span className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
                      activeVideo === i ? 'bg-accent text-white' : 'bg-white/10 text-white/60'
                    }`}>
                      {activeVideo === i && isPlaying ? (
                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zM7 8a1 1 0 012 0v4a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v4a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" />
                        </svg>
                      ) : (
                        <svg className="w-3 h-3 ml-0.5" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" />
                        </svg>
                      )}
                    </span>
                    <div>
                      <p className={`text-sm font-medium ${activeVideo === i ? 'text-white' : 'text-white/70'}`}>
                        {t(`download.videos.${video.key}`)}
                      </p>
                      <p className="text-xs text-gray-400 line-clamp-1">
                        {t(`download.videos.${video.key}Desc`)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>

              <button
                onClick={handlePlayPause}
                className="flex items-center gap-2 bg-accent hover:bg-accent-dark backdrop-blur-sm rounded-full px-6 py-3 transition-colors duration-300 cursor-pointer"
              >
                {isPlaying ? (
                  <svg className="w-4 h-4 text-white" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zM7 8a1 1 0 012 0v4a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v4a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" />
                  </svg>
                ) : (
                  <svg className="w-4 h-4 text-white" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" />
                  </svg>
                )}
                <span className="text-white text-sm font-medium">
                  {isPlaying ? t('home.factoryVideo.pauseVideo') : t('home.factoryVideo.watchVideo')}
                </span>
              </button>
            </div>
            <div className="relative group">
              <div className="absolute -inset-4 bg-gradient-to-r from-accent/20 to-transparent rounded-3xl blur-xl opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
              <div className="relative rounded-2xl overflow-hidden shadow-2xl bg-black">
                <video
                  ref={videoRef}
                  id="factory-video"
                  className="w-full h-auto object-contain"
                  poster="/assets/images/company/production-equipment-reference.png"
                  preload="metadata"
                  playsInline
                  onTimeUpdate={handleTimeUpdate}
                  onLoadedMetadata={handleLoadedMetadata}
                  onEnded={handleVideoEnded}
                  onClick={handlePlayPause}
                >
                  <source src={videoList[activeVideo].src} type="video/mp4" />
                  {t('home.factoryVideo.browserFallback')}
                </video>
                
                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 via-black/50 to-transparent p-4">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={handlePlayPause}
                      className="w-10 h-10 flex items-center justify-center bg-white/20 hover:bg-white/30 backdrop-blur-sm rounded-full transition-colors cursor-pointer"
                    >
                      {isPlaying ? (
                        <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zM7 8a1 1 0 012 0v4a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v4a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" />
                        </svg>
                      ) : (
                        <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" />
                        </svg>
                      )}
                    </button>
                    
                    <div className="flex-1 flex items-center gap-3">
                      <span className="text-white text-sm font-medium">{formatTime(currentTime)}</span>
                      <div
                        className="flex-1 h-1 bg-white/30 rounded-full cursor-pointer relative"
                        onClick={handleProgressClick}
                      >
                        <div
                          className="absolute top-0 left-0 h-full bg-accent rounded-full"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                      <span className="text-white text-sm font-medium">{formatTime(duration)}</span>
                    </div>
                    
                    <span className="text-white/80 text-sm">{t('home.factoryVideo.overview')}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-28 bg-gradient-to-b from-white to-gray-50">
        <div className="max-w-5xl mx-auto px-6 lg:px-8 text-center">
          <div className="inline-flex items-center gap-2 bg-accent/10 rounded-full px-4 py-2 mb-8">
            <svg className="w-5 h-5 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
            <span className="text-accent-dark text-sm font-medium">{t('home.contactCTA.tagline')}</span>
          </div>
          <h2 className="text-4xl md:text-5xl lg:text-6xl font-heading font-bold text-primary mb-6">
            {t('home.contactCTA.title')}
          </h2>
          <p className="text-secondary text-lg max-w-2xl mx-auto mb-12">
            {t('home.contactCTA.subtitle')}
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              href="/contact"
              className="inline-flex items-center bg-primary text-white px-10 py-4 text-sm font-semibold tracking-wider hover:bg-secondary transition-all duration-300 cursor-pointer rounded-full hover:shadow-lg hover:shadow-primary/25 group"
            >
              {t('home.contactCTA.button')}
              <svg className="ml-2 w-4 h-4 group-hover:translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" />
              </svg>
            </Link>
            <Link
              href="/download"
              className="inline-flex items-center border-2 border-primary text-primary px-10 py-4 text-sm font-semibold tracking-wider hover:bg-primary hover:text-white transition-all duration-300 cursor-pointer rounded-full"
            >
              {t('home.downloadCatalog')}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};

export default HomePage;
