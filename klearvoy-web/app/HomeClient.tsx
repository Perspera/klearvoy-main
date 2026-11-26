'use client';

// 首页正文（客户端视图）。metadata 与「服务端渲染能力」由同目录的 page.tsx 提供：
// 此前这里整体是 'use client'，而客户端组件不能导出 metadata —— 首页只能用根布局的默认
// title/description（值本身是对的，但首页对自己的 metadata 没有所有权，且无法服务端取数）。

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useTranslation } from 'react-i18next';
import { motion, useReducedMotion } from 'framer-motion';
import ProductShowcase from '../components/home/ProductShowcase';
import CtaBand from '../components/layout/CtaBand';
import type { HomeShowcaseGroup } from '@/lib/catalog';
import { ArrowRight } from '@/components/icons';

/**
 * 工厂视频播放列表（OP-62）。
 *
 * `captions` 是**字幕文件名前缀**，实际请求路径由 `captionSrc()` 按当前语言拼出。
 * 之所以不写死 `.vtt` 全路径：`<video>` 的 `src` 是**运行时切换**的，`<track>` 必须跟着切
 * （见下方 `<track key={...}>` 的注释），把"语言"这个维度留到渲染期拼比预生成 3×10 个
 * 常量更不容易漂移。字幕产物由 `scripts/gen-captions.mjs` 从 `captions-source.mjs` 生成，
 * 源与产物不一致时 `lib/video-captions.test.ts` 会红。
 */
const videoList = [
  { key: 'factoryOverview', src: '/assets/videos/factory-overview.mp4', captions: 'factory-overview' },
  { key: 'productionLine', src: '/assets/videos/factory-production-line.mp4', captions: 'factory-production-line' },
  { key: 'factoryShowcase', src: '/assets/videos/factory-showcase-20260422.mp4', captions: 'factory-showcase' },
];

/**
 * 字幕**有意只做 zh + en**（站点虽 10 语言）：字幕是逐句人工翻译，10 语言 = 30 份长期维护量。
 * 当前语言不在其中时返回 null —— 不加 `<track>`，浏览器**不会**因 `srclang` 不匹配而报错
 * （若强行挂一个 srcLang 不符的 track，CC 菜单里会出现对不上的语言，比没有更糟）。
 * 扩语言：在 `scripts/captions-source.mjs` 的 `CAPTION_LANGS` 加键 + 重新生成即可。
 */
const CAPTION_LANGS = ['zh', 'en'] as const;

/**
 * 当前播放的视频条目。
 *
 * `activeVideo` 只由 `switchVideo(i)`（`videoList.map` 的索引）与初始值 0 写入，恒在范围内；
 * 这里仍显式回落到首项，是为了让"索引越界"表现为**播放第一个视频**而不是渲染时取 `.src` 崩溃
 * （`noUncheckedIndexedAccess` 打开后类型上也必须给出这个回落）。
 */
const videoAt = (index: number) => videoList[index] ?? videoList[0]!;

/**
 * 找出当前语言对应的字幕语言码；不支持则 null。
 *
 * ⚠️ **不要从 `.vtt` 路径反推语言**（`src.slice(src.lastIndexOf('.') + 1, -4)`）：
 * `.vtt` 的点就是最后一个点，`+1` 之后只剩 `vtt`、再 `-4` 正好切空 —— 得到 `srcLang=""`。
 * 浏览器不会因此报错，但 CC 菜单里这一轨**没有语言标识**（辅助技术拿不到语言，
 * 多语言用户也无法辨认），属静默失效。2026-09-28 由真实浏览器探针实测抓到。
 * 同批删掉了原来那个「拼路径 + 反推语言」的 `captionSrc()` —— 留着会有两个真相来源。
 */
function captionLang(lang: string): string | null {
  const base = lang.split('-')[0] ?? '';
  return (CAPTION_LANGS as readonly string[]).includes(base) ? base : null;
}

/**
 * `latestNews` 是一个**服务端组件插槽**：首页的「最新动态」区块要在首屏 HTML 里就有内容，
 * 因此它必须由服务端取数（`components/home/LatestNews.tsx`），而本组件是客户端组件。
 * 把服务端组件作为 prop 传进来渲染，是让两者共存的标准做法 —— 本组件不关心它取什么数、
 * 取不到时是什么（那边返回 null，这里什么都不渲染）。
 */
const HomeClient: React.FC<{ latestNews?: React.ReactNode; productGroups?: HomeShowcaseGroup[] }> = ({
  latestNews,
  productGroups = [],
}) => {
  const { t, i18n } = useTranslation();
  const reduceMotion = useReducedMotion();
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const [activeVideo, setActiveVideo] = React.useState(0);
  const [isPlaying, setIsPlaying] = React.useState(false);
  const [currentTime, setCurrentTime] = React.useState(0);
  const [duration, setDuration] = React.useState(0);
  /**
   * 画幅按元数据实测，不按片名猜。三个工厂片都是 1080×1920，默认 9:16，
   * 这样首帧不会先套进 16:9 黑盒。加载后若比例不同，容器跟着视频走。
   */
  const [frame, setFrame] = React.useState({ w: 9, h: 16 });
  const [progress, setProgress] = React.useState(0);

  const switchVideo = (index: number) => {
    setActiveVideo(index);
    setIsPlaying(false);
    setFrame({ w: 9, h: 16 });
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
    if (!videoRef.current) return;
    setDuration(videoRef.current.duration);
    const { videoWidth, videoHeight } = videoRef.current;
    if (videoWidth > 0 && videoHeight > 0) setFrame({ w: videoWidth, h: videoHeight });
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

  return (
    <div className="min-h-dvh bg-white">
      {/* ===== Hero — Left-aligned, asymmetric (taste-skill: NO centered hero) ===== */}
      <section className="relative flex min-h-[min(560px,88svh)] items-center overflow-hidden bg-ink lg:min-h-[520px]">
        <div className="absolute inset-0">
          <Image src="/assets/images/hero/home-banner-bg.png" alt="" fill className="object-cover" preload sizes="100vw" quality={90} />
          {/* 蒙层锁在「匠心品质」那一档：左侧实色 Ink，最薄处仍是 ink/88。
              旧的 to-ink/45 叠在亮柜照片上，右半幅会跟着高光变浅。
              渐变随 dir 镜像，RTL 下文案仍落在深的一侧。 */}
          <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r rtl:bg-gradient-to-l from-ink via-ink/92 to-ink/88" />
        </div>
        <div className="relative z-10 mx-auto w-full max-w-7xl px-6 py-16 lg:px-8 lg:py-hero">
          <div className="max-w-2xl">
            <motion.div data-reveal initial={reduceMotion ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={reduceMotion ? { duration: 0 } : { duration: 0.6, ease: [0.16, 1, 0.3, 1] }}>
              {/* 青瓷刻度线：全页 eyebrow 体系的起点 */}
              <span aria-hidden="true" className="mb-8 block h-[3px] w-9 rounded-full bg-accent" />
              <h1 className="text-h1 text-white mb-4">{t('home.heroTitle')}</h1>
              <p className="text-body text-zinc-400 mb-8 max-w-lg">{t('home.heroSubtitle')}</p>
              <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap">
                <Link href="/products" className="btn-on-ink">
                  {t('home.exploreProducts')}
                  <ArrowRight size={16} />
                </Link>
                <Link href="/contact" className="btn-ghost-dark">
                  {t('home.contactUs')}
                </Link>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ===== About — Split layout (taste-skill: asymmetric) ===== */}
      <section className="py-section bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-12 items-center">
            <div className="lg:col-span-3 relative">
              <div className="absolute -top-4 -start-4 w-full h-full border border-zinc-200 rounded-2xl" />
              <div className="relative h-[480px] rounded-2xl overflow-hidden">
                {/* 原用 production-equipment-reference.png：它只有 618px 宽、且是竖版 618x1154，
                    放进这个约 704x480 的横版盒会 1.14 倍放大并丢掉约 64% 的画面高度。
                    改用同目录的横版 engineering-solution-scene.png（1210x678，缩到 0.71 倍），
                    在现有资产里这是与"生产/工程"文案最匹配且分辨率足够的一张。 */}
                <Image src="/assets/images/products/engineering-solution-scene.png" alt={t('about.productionImageAlt')} fill className="object-cover" sizes="(min-width: 1024px) 704px, 100vw" quality={85} loading="lazy" />
              </div>
            </div>
            <div className="lg:col-span-2">
              <p className="flex items-center gap-3 text-caption font-medium uppercase tracking-[0.2em] text-zinc-500 mb-4">
                <span aria-hidden="true" className="inline-block h-px w-8 bg-accent" />
                {t('nav.about')}
              </p>
              <h2 className="text-h2 md:text-h2-lg text-zinc-900 mb-6">{t('home.aboutTitle')}</h2>
              <p className="text-zinc-500 leading-relaxed mb-4">{t('home.aboutDescription1')}</p>
              <p className="text-zinc-500 leading-relaxed mb-8">{t('home.aboutDescription2')}</p>
              <Link href="/about" className="group inline-flex items-center gap-1 rounded-2xl text-sm font-semibold text-accent-deep transition-colors hover:text-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-deep focus-visible:ring-offset-2">
                {t('home.learnMore')}
                <ArrowRight size={16} className="group-hover:translate-x-1 rtl:group-hover:-translate-x-1 transition-transform" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ===== Products — Zig-zag asymmetric (taste-skill: NO 3-column grid) ===== */}
      <section className="bg-[var(--surface)] py-section">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="mb-12">
            <p className="mb-3 flex items-center gap-3 text-caption font-medium uppercase tracking-[0.2em] text-zinc-500">
              <span aria-hidden="true" className="inline-block h-px w-8 bg-accent" />
              {t('nav.products')}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <h2 className="text-h2 text-zinc-900 md:text-h2-lg">{t('home.featuredProducts')}</h2>
              <Link href="/products" className="group inline-flex shrink-0 items-center gap-2 rounded-2xl font-display text-xs font-semibold text-accent-deep transition-colors hover:text-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-deep focus-visible:ring-offset-2">
                {t('home.viewAll')}
                <ArrowRight size={16} className="transition-transform group-hover:translate-x-1 rtl:group-hover:-translate-x-1" />
              </Link>
            </div>
            <p className="mt-4 max-w-2xl leading-relaxed text-zinc-500">{t('home.featuredProductsDesc')}</p>
          </div>
          <ProductShowcase groups={productGroups} />
        </div>
      </section>

      {/* ===== Latest news（服务端渲染，见 app/page.tsx 的插槽） ===== */}
      {latestNews}

      {/* ===== Video ===== */}
      <section className="py-section bg-zinc-950 relative overflow-hidden">
        <div className="max-w-[1200px] mx-auto px-6 lg:px-8 relative z-10">
          <p className="flex items-center gap-3 text-caption font-medium uppercase tracking-[0.2em] text-zinc-400 mb-3">
            <span aria-hidden="true" className="inline-block h-px w-8 bg-accent" />
            {t('home.factoryVideo.label')}
          </p>
          <h2 className="text-h2 md:text-h2-lg text-white mb-4">{t('home.factoryVideo.title')}</h2>
          <p className="text-zinc-400 leading-relaxed mb-8 max-w-2xl">{t('home.factoryVideo.description')}</p>

          {/* src 必须在 <video> 上（见 switchVideo 注释）。
              preload 保持 metadata：实测 preload="none" 时浏览器在首次 play 之前拿不到 duration，
              自定义进度条会停在 0:00/0:00 且拖动/键盘定位全部无效 —— 那是把性能优化做成了功能回归。
              体积与 faststart 已实测（2026-09-22，解析顶层 box）：三个 mp4 分别是 30.9 / 7.1 / 17.1 MiB，
              且顺序都是 ftyp -> moov -> free -> mdat，即 **moov 已在 mdat 之前、faststart 已生效**。
              此前这里写的是"22~24MB、moov 在文件尾部导致无 faststart，需在资产侧重新编码"——
              两条都对不上现状（三个文件在本仓只有一次提交，大小从未变过），会把人引去做无用功，已改正。
              体积偏大是可选项（要再压只能降码率/分辨率），不是缺陷。
              字幕轨已于 2026-09-28 补上（OP-62，见下方 <track>）；逐句稿仍是占位文本，
              待真实字幕稿替换 `scripts/captions-source.mjs` 后重新生成即可，代码侧不需再改。 */}
          {/* 居中窄画幅：宽度跟着视频比例（默认 9:16），两侧是本区的 bg-zinc-950，
              不再套一层 16:9 黑盒或模糊海报去填横宽。 */}
          <div
            className="mx-auto"
            style={{ width: `min(100%, calc(min(70svh, 34rem) * ${frame.w} / ${frame.h}))` }}
          >
          <div className="relative overflow-hidden rounded-2xl bg-zinc-950" style={{ aspectRatio: `${frame.w} / ${frame.h}` }}>
            {/* 画面热区是按钮，不把 onClick 挂在 <video> 上。
                <video> 不在 Tab 序列里，也没有按钮角色：鼠标能点播放，键盘和读屏不行。
                按钮只盖住画面（inset），控制条在这个盒子外面，焦点顺序不被挡住。
                焦点环用 inset + white/70：父级 overflow-hidden 会裁掉外扩的环，
                深底上 70% 白与控制条播放按钮、.btn-ghost-dark 同一口径（非文本对比度 > 3:1）。 */}
            <video ref={videoRef} src={videoAt(activeVideo).src} aria-label={t('home.factoryVideo.title')} className="h-full w-full object-contain" poster="/assets/images/company/production-equipment-reference.png" preload="metadata" playsInline onTimeUpdate={handleTimeUpdate} onLoadedMetadata={handleLoadedMetadata} onEnded={() => setIsPlaying(false)}>
              {/*
                OP-62 字幕轨（WCAG 1.2.2）。
                ⚠️ `key` 必须同时含**视频索引**与**语言**：React 对 `<track>` 不保证在属性变化时
                重新加载字幕（它走的是媒体元素子节点的资源选择，只在 DOM 节点被替换/`load()` 时
                重跑）。只改 `src` 属性会静默沿用旧字幕 —— 与 `<video src>` 必须从 `<source>`
                挪到元素自身、且切视频后要 `load()` 是同一类坑（见 switchVideo 上方注释）。
                带上 key 后切换视频/语言会重建该节点，字幕随之更新。
                语言不在支持列表时 `captionSrc` 返回 null —— 不渲染 track，而不是挂一个
                语言对不上的空 track（后者会在 CC 菜单里出现错语言，比没有更糟）。
              */}
              {(() => {
                const lang = captionLang(i18n.language);
                if (!lang) return null;
                const cs = `/assets/videos/captions/${videoAt(activeVideo).captions}.${lang}.vtt`;
                return (
                  <track
                    key={`${activeVideo}-${cs}`}
                    kind="captions"
                    src={cs}
                    srcLang={lang}
                    label={lang === 'zh' ? '中文' : 'English'}
                    default
                  />
                );
              })()}
              {t('home.factoryVideo.browserFallback')}
            </video>
            <button
              type="button"
              onClick={handlePlayPause}
              aria-label={isPlaying ? t('home.factoryVideo.pauseVideo') : t('home.factoryVideo.watchVideo')}
              className="absolute inset-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/70"
            />
          </div>

          {/* 进度条跟画幅同宽，不拉到整区。 */}
          <div className="mt-4 flex items-center gap-3">
            <button onClick={handlePlayPause} aria-label={isPlaying ? t('home.factoryVideo.pauseVideo') : t('home.factoryVideo.watchVideo')} className="w-8 h-8 flex items-center justify-center bg-white/10 hover:bg-white/20 rounded-full transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
              <svg aria-hidden="true" className="w-3.5 h-3.5 text-white" fill="currentColor" viewBox="0 0 20 20">{isPlaying ? <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zM7 8a1 1 0 012 0v4a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v4a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" /> : <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" />}</svg>
            </button>
            <span className="text-white/60 text-xs font-mono w-10 text-end shrink-0">{fmt(currentTime)}</span>
            <div role="slider" tabIndex={0} aria-label={t('home.factoryVideo.title')} aria-valuemin={0} aria-valuemax={Math.round(Number.isFinite(duration) ? duration : 0)} aria-valuenow={Math.round(currentTime)} aria-valuetext={fmt(currentTime)} className="flex-1 h-1 bg-white/10 rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70" onClick={handleProgressClick} onKeyDown={handleProgressKeyDown}>
              <div className="h-full bg-white/60 rounded-full" style={{ width: `${progress}%` }} />
            </div>
            <span className="text-white/60 text-xs font-mono w-10 shrink-0">{fmt(duration)}</span>
          </div>
          </div>

          {/* Playlist */}
          <div className="flex flex-wrap gap-3 mt-6">
            {videoList.map((v, i) => (
              <button key={v.key} onClick={() => switchVideo(i)}
                className={`flex items-center gap-2 text-start px-4 py-2.5 rounded-2xl transition-colors cursor-pointer text-sm ${activeVideo === i ? 'bg-white/10 border border-white/20' : 'border border-transparent hover:bg-white/5'}`}>
                <span className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${activeVideo === i ? 'bg-white text-zinc-900' : 'bg-white/10 text-white/60'}`}>
                  <svg className="w-3 h-3 ms-0.5" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" /></svg>
                </span>
                <span className={`font-medium ${activeVideo === i ? 'text-white' : 'text-white/70'}`}>{t(`download.videos.${v.key}`)}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* ===== CTA ===== */}
      <CtaBand title={t('home.contactCTA.title')} subtitle={t('home.contactCTA.subtitle')}>
        <Link href="/contact" className="btn-on-ink">
          {t('home.contactCTA.button')}
          <ArrowRight size={16} />
        </Link>
        <Link href="/download" className="btn-ghost-dark">{t('home.downloadCatalog')}</Link>
      </CtaBand>
    </div>
  );
};

export default HomeClient;
