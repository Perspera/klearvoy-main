'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';

const AboutPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isZh = i18n.language === 'zh';

  return (
    <div className="min-h-screen bg-background">
      {/* A: Immersive Hero */}
      <section className="relative min-h-[70vh] flex items-center overflow-hidden">
        <div className="absolute inset-0">
          <Image
            src="/assets/images/company/production-equipment-reference.png"
            alt=""
            fill
            className="object-cover"
            priority
          />
          <div className="absolute inset-0 bg-black/55" />
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 w-full py-20">
          {/* F: Breadcrumb */}
          <nav className="text-sm text-white/50 mb-12">
            <Link href="/" className="hover:text-white transition-colors">
              {isZh ? '首页' : 'Home'}
            </Link>
            <span className="mx-2">/</span>
            <span className="text-white/80">{t('about.title')}</span>
          </nav>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-16 items-center">
            <div>
              <p className="text-sm tracking-widest text-accent mb-4 uppercase">
                {t('about.ourStory').toUpperCase()}
              </p>
              <h1 className="text-4xl md:text-5xl lg:text-6xl font-heading font-bold text-white mb-6 leading-tight">
                {t('about.storyTitle')}
              </h1>
              <p className="text-gray-300 text-lg leading-relaxed">
                {t('about.heroSubtitle')}
              </p>
            </div>
            <div className="hidden lg:block" />
          </div>
        </div>
      </section>

      {/* C: Factory + Story */}
      <section className="py-24 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
            <div className="space-y-5">
              <div className="relative h-72 lg:h-80 rounded-2xl overflow-hidden">
                <Image
                  src="/assets/images/products/engineering-solution-scene.png"
                  alt={isZh ? '品控检测' : 'Quality Control'}
                  fill
                  className="object-cover"
                  loading="lazy"
                />
              </div>
              <div className="relative h-56 lg:h-64 rounded-2xl overflow-hidden">
                <Image
                  src="/assets/images/hero/home-banner-bg.png"
                  alt={isZh ? '工厂车间' : 'Factory Workshop'}
                  fill
                  className="object-cover"
                  loading="lazy"
                />
              </div>
            </div>
            <div>
              <p className="text-sm tracking-widest text-accent-dark mb-4 uppercase">
                {t('about.factoryTitle').toUpperCase()}
              </p>
              <h2 className="text-3xl font-heading font-bold text-primary mb-6">
                {t('about.factoryDescription')}
              </h2>
              <p className="text-secondary leading-relaxed mb-4">
                {t('about.storyDescription1')}
              </p>
              <p className="text-secondary leading-relaxed">
                {t('about.storyDescription2')}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Team Section - standalone full-width photo */}
      <section className="py-24 bg-card-bg">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="text-center mb-12">
            <p className="text-sm tracking-widest text-accent-dark mb-4 uppercase">
              {isZh ? '我们的团队' : 'Our Team'}
            </p>
            <h2 className="text-4xl font-heading font-bold text-primary">
              {isZh ? '全球销售与服务团队' : 'Global Sales & Service Team'}
            </h2>
          </div>
          <div className="relative h-[400px] lg:h-[560px] rounded-2xl overflow-hidden max-w-5xl mx-auto">
            <Image
              src="/assets/images/team/global-sales-team.png"
              alt={isZh ? 'Klearvoy 全球销售团队' : 'Klearvoy Global Sales Team'}
              fill
              className="object-contain"
              loading="lazy"
            />
          </div>
        </div>
      </section>

      {/* Our Strengths */}
      <section className="py-24 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="text-center mb-16">
            <p className="text-sm tracking-widest text-accent-dark mb-4 uppercase">{t('home.whyChooseUs').toUpperCase()}</p>
            <h2 className="text-4xl font-heading text-primary">{t('about.ourStrengths')}</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
            <div className="bg-white p-10 hover:shadow-lg transition-smooth">
              <div className="w-16 h-16 bg-accent/20 flex items-center justify-center mb-6">
                <svg className="w-8 h-8 text-accent-dark" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="text-xl font-heading text-primary mb-4">{t('about.strength1.title')}</h3>
              <p className="text-secondary leading-relaxed">
                {t('about.strength1.description')}
              </p>
            </div>

            <div className="bg-white p-10 hover:shadow-lg transition-smooth">
              <div className="w-16 h-16 bg-accent/20 flex items-center justify-center mb-6">
                <svg className="w-8 h-8 text-accent-dark" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
                </svg>
              </div>
              <h3 className="text-xl font-heading text-primary mb-4">{t('about.strength2.title')}</h3>
              <p className="text-secondary leading-relaxed">
                {t('about.strength2.description')}
              </p>
            </div>

            <div className="bg-white p-10 hover:shadow-lg transition-smooth">
              <div className="w-16 h-16 bg-accent/20 flex items-center justify-center mb-6">
                <svg className="w-8 h-8 text-accent-dark" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="text-xl font-heading text-primary mb-4">{t('about.strength3.title')}</h3>
              <p className="text-secondary leading-relaxed">
                {t('about.strength3.description')}
              </p>
            </div>

            <div className="bg-white p-10 hover:shadow-lg transition-smooth">
              <div className="w-16 h-16 bg-accent/20 flex items-center justify-center mb-6">
                <svg className="w-8 h-8 text-accent-dark" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="text-xl font-heading text-primary mb-4">{t('about.strength4.title')}</h3>
              <p className="text-secondary leading-relaxed">
                {t('about.strength4.description')}
              </p>
            </div>
          </div>
        </div>
      </section>

    </div>
  );
};

export default AboutPage;
