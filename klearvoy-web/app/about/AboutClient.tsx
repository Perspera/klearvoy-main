'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { ArrowRight, CheckCircle, CurrencyDollar, Globe, Sliders } from '@/components/icons';

const fadeIn = { initial: { opacity: 0, y: 20 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-40px' }, transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] as const } };

/**
 * 强项列表。图标存的是**组件引用**而不是 SVG 路径字符串——
 * 存路径字符串时，那个 `<svg>` 只能写死在渲染处，换图标库得同时改数据和 JSX；
 * 存组件引用则数据和图标实现解耦，渲染处 `<s.Icon />` 一行不用动。
 */
const strengths = [
  { Icon: CheckCircle, key: 'strength1' },
  { Icon: Sliders, key: 'strength2' },
  { Icon: Globe, key: 'strength3' },
  { Icon: CurrencyDollar, key: 'strength4' },
];

const AboutClient: React.FC = () => {
  const { t } = useTranslation();

  return (
    <div className="min-h-dvh bg-white">
      {/* Hero — left aligned on dark image */}
      <section className="relative flex min-h-[520px] items-center overflow-hidden bg-ink">
        <div className="absolute inset-0">
          {/* 原用 production-equipment-reference.png（618x1154 竖版）铺满 100vw，1920 视口下放大近 3 倍发虚；
              改用现有资产里唯一 2000px 级的横版图 home-banner-bg.png（2024x1130，约 0.95 倍）。 */}
          <Image src="/assets/images/hero/home-banner-bg.png" alt="" fill className="object-cover opacity-50" preload sizes="100vw" quality={90} />
          <div className="absolute inset-0 bg-gradient-to-r rtl:bg-gradient-to-l from-ink via-ink/70 to-ink/30" />
        </div>
        <div className="relative z-10 mx-auto w-full max-w-7xl px-6 py-hero lg:px-8">
          <nav className="mb-8 text-body-sm text-white/70">
            <Link href="/" className="transition-colors hover:text-white">
              {t('nav.home')}
            </Link>
            <span className="mx-2 text-white/60">/</span>
            {/* 当前页：aria-current 让读屏能区分"链接"与"当前位置" */}
            <span className="text-white" aria-current="page">{t('about.title')}</span>
          </nav>
          <div className="max-w-2xl">
            <span aria-hidden="true" className="mb-6 block h-[3px] w-9 rounded-full bg-accent" />
            <p className="mb-6 text-caption font-medium uppercase tracking-[0.25em] text-zinc-400">{t('about.ourStory')}</p>
            <h1 className="mb-6 text-h1 text-white">{t('about.storyTitle')}</h1>
            <p className="max-w-lg text-body leading-relaxed text-zinc-400">{t('about.heroSubtitle')}</p>
          </div>
        </div>
      </section>

      {/* Story + Factory — asymmetric split */}
      <section className="bg-white py-section">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-16 items-start">
            <motion.div {...fadeIn} data-reveal className="lg:col-span-3 space-y-6">
              <div className="relative h-80 rounded-2xl overflow-hidden">
                <Image src="/assets/images/products/engineering-solution-scene.png" alt={t('about.productionImageAlt')} fill className="object-cover" loading="lazy" sizes="(min-width: 1024px) 60vw, 100vw" />
              </div>
              {/* 真实工厂实拍图 production-equipment-reference.png 是 618x1154 的**竖版**。
                  上一轮它被用在横版盒里（object-cover 会裁掉约八成画面），因此当时换成了横版资产。
                  现在按你的要求换回这张真实工厂图，但**按它的原生比例给一个竖版盒**：
                  盒子宽高比 = 618/1154，object-cover 在这种情况下等价于 object-contain（不裁切），
                  再用 max-w-[300px] 居中限制宽度，避免竖版图把整栏拉得过高。
                  300px 相对 618px 源图是 0.49 倍缩小，不放大、不发虚。 */}
              <div className="relative mx-auto w-full max-w-[300px] aspect-[618/1154] rounded-2xl overflow-hidden">
                <Image src="/assets/images/company/production-equipment-reference.png" alt={t('about.facilityImageAlt')} fill className="object-cover" loading="lazy" sizes="300px" />
              </div>
            </motion.div>
            <motion.div {...fadeIn} transition={{ ...fadeIn.transition, delay: 0.1 }} data-reveal className="lg:col-span-2">
              {/* 这里原先把 factoryTitle 当装饰性 eyebrow、把整句 factoryDescription 当 h2 ——
                  语义上把一句话做成了标题。改为：factoryTitle 是这一栏的 h2，factoryDescription 是导语。 */}
              <span aria-hidden="true" className="mb-4 block h-[3px] w-9 rounded-full bg-accent" />
              <h2 className="mb-6 text-h2 text-ink">{t('about.factoryTitle')}</h2>
              <p className="mb-4 leading-relaxed text-zinc-600">{t('about.factoryDescription')}</p>
              <p className="mb-4 leading-relaxed text-zinc-600">{t('about.storyDescription1')}</p>
              <p className="mb-4 leading-relaxed text-zinc-600">{t('about.storyDescription2')}</p>
              {/* storyDescription3 是 10 种语言都翻译好、但此前从未被渲染的一段（研发团队 + 售后体系） */}
              <p className="leading-relaxed text-zinc-600">{t('about.storyDescription3')}</p>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Team —— 2026-10-26 按用户要求暂时整节下线（含 "Our Team / Global Sales & Service Team" 标题）。
          只留图会让标题悬空，所以标题与图一起隐藏；i18n 键 about.ourTeam / teamTitle / teamImageAlt 保留不动，
          恢复时解开这段注释即可。
          ⚠️ 资产 /assets/images/team/global-sales-team.png 仍被 /cases（背景，opacity-50）与
          /download（视频缩略图）引用，不要因为这里不再渲染就删图。 */}
      {/* <section className="py-28 bg-zinc-50">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="mb-12">
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-zinc-500 mb-3">{t('about.ourTeam')}</p>
            <h2 className="text-3xl md:text-4xl font-semibold tracking-tight text-zinc-900">{t('about.teamTitle')}</h2>
          </div>
          <div className="relative h-[400px] lg:h-[560px] rounded-2xl overflow-hidden">
            <Image src="/assets/images/team/global-sales-team.png" alt={t('about.teamImageAlt')} fill className="object-contain" loading="lazy" />
          </div>
        </div>
      </section> */}

      {/* Strengths — 2-col zig-zag */}
      <section className="bg-[var(--surface)] py-section">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className="mb-12">
            <span aria-hidden="true" className="mb-4 block h-[3px] w-9 rounded-full bg-accent" />
            <p className="mb-3 text-caption font-medium uppercase tracking-[0.2em] text-zinc-500">{t('home.whyChooseUs')}</p>
            <h2 className="text-h2 text-ink md:text-h2-lg">{t('about.ourStrengths')}</h2>
          </div>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {strengths.map((s, i) => (
              <motion.div key={s.key} {...fadeIn} transition={{ ...fadeIn.transition, delay: i * 0.08 }} data-reveal className="rounded-2xl border border-[var(--border-soft)] bg-white p-8 transition-shadow duration-300 hover:shadow-[0_12px_32px_-12px_rgba(18,22,26,0.08)]">
                <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)]">
                  <s.Icon size={24} className="text-accent-deep" />
                </div>
                <h3 className="mb-3 text-h4 text-ink">{t(`about.${s.key}.title`)}</h3>
                <p className="text-body-sm leading-relaxed text-zinc-600">{t(`about.${s.key}.description`)}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* 收尾 CTA 用青砚 v4 深色带。主按钮走现有浅色档（白底墨字），
          因为白底墨字的 btn-on-ink 在另一条公共样式改动里，这里不另写一套按钮。
          窄屏两个动作竖向叠放。 */}
      <section className="bg-gradient-to-br from-ink via-ink-soft to-accent-deep px-6 py-section text-white lg:px-8">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 sm:flex-row sm:flex-wrap sm:items-center">
          <div>
            <h2 className="mb-2 text-h2 text-white md:text-h2-lg">{t('about.ctaTitle')}</h2>
            <p className="max-w-xl text-white/70">{t('about.ctaSubtitle')}</p>
          </div>
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Link href="/contact" className="btn-secondary w-full sm:w-auto">
              {t('about.ctaButton')}
              <ArrowRight size={16} />
            </Link>
            <Link href="/download" className="btn-ghost-dark w-full sm:w-auto">{t('home.downloadCatalog')}</Link>
          </div>
        </div>
      </section>
    </div>
  );
};

export default AboutClient;
