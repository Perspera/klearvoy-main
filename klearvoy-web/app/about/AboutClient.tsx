'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';

const fadeIn = { initial: { opacity: 0, y: 20 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-40px' }, transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] as const } };

const strengths = [
  { icon: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z', key: 'strength1' },
  { icon: 'M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4', key: 'strength2' },
  { icon: 'M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z', key: 'strength3' },
  { icon: 'M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z', key: 'strength4' },
];

interface Certification {
  name: string;
  desc: string;
}

const AboutClient: React.FC = () => {
  const { t } = useTranslation();

  // about.certifications 在语言包里是**数组**：i18next 默认会把数组结构保留下来，
  // 但必须以 returnObjects: true 取值，否则返回的是字符串化的结果。
  // 这里做一次运行时兜底：取不到数组就不渲染该区块（宁可少一块，也不要渲染出 [object Object]）。
  const certificationsRaw = t('about.certifications', { returnObjects: true }) as unknown;
  const certifications: Certification[] = Array.isArray(certificationsRaw)
    ? (certificationsRaw as Certification[]).filter((c) => c && typeof c.name === 'string')
    : [];

  return (
    <div className="min-h-screen bg-white">
      {/* Hero — left aligned on dark image */}
      <section className="relative min-h-[80dvh] flex items-center bg-zinc-950 overflow-hidden">
        <div className="absolute inset-0">
          {/* 原用 production-equipment-reference.png（618x1154 竖版）铺满 100vw，1920 视口下放大近 3 倍发虚；
              改用现有资产里唯一 2000px 级的横版图 home-banner-bg.png（2024x1130，约 0.95 倍）。 */}
          <Image src="/assets/images/hero/home-banner-bg.png" alt="" fill className="object-cover opacity-50" preload sizes="100vw" quality={90} />
          <div className="absolute inset-0 bg-gradient-to-r from-zinc-950 via-zinc-950/70 to-zinc-950/30" />
        </div>
        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 w-full py-24">
          <nav className="text-sm text-zinc-500 mb-16">
            <Link href="/" className="hover:text-white transition-colors">
              {t('nav.home')}
            </Link>
            <span className="mx-2 text-zinc-600">/</span>
            {/* 当前页：aria-current 让读屏能区分"链接"与"当前位置" */}
            <span className="text-zinc-300" aria-current="page">{t('about.title')}</span>
          </nav>
          <div className="max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-[0.25em] text-zinc-400 mb-6">{t('about.ourStory')}</p>
            <h1 className="text-4xl md:text-5xl lg:text-6xl font-semibold text-white tracking-tight leading-tight mb-6">{t('about.storyTitle')}</h1>
            <p className="text-zinc-400 text-lg leading-relaxed max-w-lg">{t('about.heroSubtitle')}</p>
          </div>
        </div>
      </section>

      {/* Story + Factory — asymmetric split */}
      <section className="py-28 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-16 items-start">
            <motion.div {...fadeIn} data-reveal className="lg:col-span-3 space-y-6">
              <div className="relative h-80 rounded-2xl overflow-hidden">
                <Image src="/assets/images/products/engineering-solution-scene.png" alt={t('about.productionImageAlt')} fill className="object-cover" loading="lazy" sizes="(min-width: 1024px) 60vw, 100vw" />
              </div>
              <div className="relative h-64 rounded-2xl overflow-hidden">
                <Image src="/assets/images/hero/home-banner-bg.png" alt={t('about.facilityImageAlt')} fill className="object-cover" loading="lazy" sizes="(min-width: 1024px) 60vw, 100vw" />
              </div>
            </motion.div>
            <motion.div {...fadeIn} transition={{ ...fadeIn.transition, delay: 0.1 }} data-reveal className="lg:col-span-2">
              {/* 这里原先把 factoryTitle 当装饰性 eyebrow、把整句 factoryDescription 当 h2 ——
                  语义上把一句话做成了标题。改为：factoryTitle 是这一栏的 h2，factoryDescription 是导语。 */}
              <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 mb-6">{t('about.factoryTitle')}</h2>
              <p className="text-zinc-500 leading-relaxed mb-4">{t('about.factoryDescription')}</p>
              <p className="text-zinc-500 leading-relaxed mb-4">{t('about.storyDescription1')}</p>
              <p className="text-zinc-500 leading-relaxed mb-4">{t('about.storyDescription2')}</p>
              {/* storyDescription3 是 10 种语言都翻译好、但此前从未被渲染的一段（研发团队 + 售后体系） */}
              <p className="text-zinc-500 leading-relaxed">{t('about.storyDescription3')}</p>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Team */}
      <section className="py-28 bg-zinc-50">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="mb-12">
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-zinc-500 mb-3">{t('about.ourTeam')}</p>
            <h2 className="text-3xl md:text-4xl font-semibold tracking-tight text-zinc-900">{t('about.teamTitle')}</h2>
          </div>
          <div className="relative h-[400px] lg:h-[560px] rounded-2xl overflow-hidden">
            <Image src="/assets/images/team/global-sales-team.png" alt={t('about.teamImageAlt')} fill className="object-contain" loading="lazy" />
          </div>
        </div>
      </section>

      {/* Strengths — 2-col zig-zag */}
      <section className="py-28 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="mb-16">
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-zinc-500 mb-3">{t('home.whyChooseUs')}</p>
            <h2 className="text-3xl md:text-4xl font-semibold tracking-tight text-zinc-900">{t('about.ourStrengths')}</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {strengths.map((s, i) => (
              <motion.div key={s.key} {...fadeIn} transition={{ ...fadeIn.transition, delay: i * 0.08 }} data-reveal className="group p-8 rounded-2xl border border-zinc-100 hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.08)] transition-all duration-300">
                <div className="w-12 h-12 rounded-xl bg-zinc-50 flex items-center justify-center mb-5 group-hover:bg-zinc-100 transition-colors">
                  <svg className="w-6 h-6 text-zinc-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={s.icon} /></svg>
                </div>
                <h3 className="text-lg font-semibold text-zinc-900 mb-3">{t(`about.${s.key}.title`)}</h3>
                <p className="text-sm text-zinc-500 leading-relaxed">{t(`about.${s.key}.description`)}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Certifications — 补齐漏渲染的资质栏（about.certificationsTitle + about.certifications） */}
      {certifications.length > 0 && (
        <section className="py-28 bg-zinc-50">
          <div className="max-w-7xl mx-auto px-6 lg:px-8">
            <div className="mb-12">
              <h2 className="text-3xl md:text-4xl font-semibold tracking-tight text-zinc-900">{t('about.certificationsTitle')}</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {certifications.map((c) => (
                <div key={c.name} className="p-6 rounded-2xl border border-zinc-100 bg-white">
                  <p className="text-lg font-semibold text-zinc-900 mb-2">{c.name}</p>
                  <p className="text-sm text-zinc-500 leading-relaxed">{c.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* CTA — 补齐漏渲染的转化区（about.ctaTitle / ctaSubtitle / ctaButton）。
          底色用深色：本页 hero 是深色，用它收尾形成前后呼应；
          且上一节 strengths 是白底、认证栏是 zinc-50，CTA 若再用浅色会连成一片没有分节感。 */}
      <section className="py-28 bg-zinc-950">
        <div className="max-w-2xl mx-auto px-6 lg:px-8 text-center">
          <h2 className="text-3xl md:text-4xl font-semibold tracking-tight text-white mb-4">{t('about.ctaTitle')}</h2>
          <p className="text-zinc-400 leading-relaxed mb-8">{t('about.ctaSubtitle')}</p>
          <div className="flex flex-wrap gap-4 justify-center">
            <Link href="/contact" className="bg-white text-zinc-900 px-8 py-4 text-sm font-semibold rounded-2xl hover:bg-zinc-100 transition-all active:scale-[0.98] inline-flex items-center gap-2">
              {t('about.ctaButton')}
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
            </Link>
            <Link href="/download" className="border border-white/20 text-white px-8 py-4 text-sm font-semibold rounded-2xl hover:bg-white/10 transition-all">{t('home.downloadCatalog')}</Link>
          </div>
        </div>
      </section>
    </div>
  );
};

export default AboutClient;
