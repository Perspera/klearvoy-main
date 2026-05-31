'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';

interface CaseProject {
  id: string;
  sector: 'office' | 'hotel' | 'hospital' | 'education' | 'residential' | 'retail';
  image: string;
}

const caseProjects: CaseProject[] = [
  {
    id: 'office-tower',
    sector: 'office',
    image: '/assets/images/products/engineering-solution-scene.png',
  },
  {
    id: 'luxury-hotel',
    sector: 'hotel',
    image: '/assets/images/products/wardrobe-handle-butterfly.png',
  },
  {
    id: 'hospital-wing',
    sector: 'hospital',
    image: '/assets/images/company/production-equipment-reference.png',
  },
  {
    id: 'university-dorm',
    sector: 'education',
    image: '/assets/images/products/premium-board-materials.png',
  },
  {
    id: 'villa-compound',
    sector: 'residential',
    image: '/assets/images/products/engineering-solution-scene.png',
  },
  {
    id: 'retail-chain',
    sector: 'retail',
    image: '/assets/images/team/global-sales-team.png',
  },
];

const sectorColors: Record<string, string> = {
  office: 'from-blue-500/10 to-blue-600/5 border-blue-200',
  hotel: 'from-amber-500/10 to-amber-600/5 border-amber-200',
  hospital: 'from-emerald-500/10 to-emerald-600/5 border-emerald-200',
  education: 'from-violet-500/10 to-violet-600/5 border-violet-200',
  residential: 'from-rose-500/10 to-rose-600/5 border-rose-200',
  retail: 'from-cyan-500/10 to-cyan-600/5 border-cyan-200',
};

const sectorBadgeColors: Record<string, string> = {
  office: 'bg-blue-100 text-blue-700',
  hotel: 'bg-amber-100 text-amber-700',
  hospital: 'bg-emerald-100 text-emerald-700',
  education: 'bg-violet-100 text-violet-700',
  residential: 'bg-rose-100 text-rose-700',
  retail: 'bg-cyan-100 text-cyan-700',
};

export default function CasesPage() {
  const { t, i18n } = useTranslation();
  const isZh = i18n.language === 'zh';
  const [activeFilter, setActiveFilter] = useState<string | null>(null);
  const [selectedCase, setSelectedCase] = useState<CaseProject | null>(null);

  const filteredCases = activeFilter
    ? caseProjects.filter((c) => c.sector === activeFilter)
    : caseProjects;

  const getCaseName = (id: string): string => {
    const key = `cases.${id}.title` as const;
    return t(key);
  };

  const getCaseDescription = (id: string): string => {
    const key = `cases.${id}.description` as const;
    const translated = t(key);
    // 如果翻译 key 等于返回值说明没有对应翻译，使用回退文本
    if (translated === key) {
      return isZh
        ? '通过我们专业的五金解决方案，为客户提供高质量的产品和卓越的服务。'
        : 'Delivered high-quality hardware solutions with professional service and exceptional results.';
    }
    return translated;
  };

  const filters = [
    { key: null, label: isZh ? '全部案例' : 'All Cases' },
    { key: 'office', label: isZh ? '办公空间' : 'Office' },
    { key: 'hotel', label: isZh ? '酒店' : 'Hotel' },
    { key: 'hospital', label: isZh ? '医疗' : 'Healthcare' },
    { key: 'education', label: isZh ? '教育' : 'Education' },
    { key: 'residential', label: isZh ? '住宅' : 'Residential' },
    { key: 'retail', label: isZh ? '商业零售' : 'Retail' },
  ];

  return (
    <div className="min-h-screen bg-background">
      {/* Hero Banner */}
      <section className="relative h-[55vh] flex items-center">
        <div className="absolute inset-0">
          <Image
            src="/assets/images/team/global-sales-team.png"
            alt={isZh ? '案例展示' : 'Success Cases'}
            fill
            className="object-cover"
            priority
            sizes="100vw"
            quality={90}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/50 to-black/30" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
        </div>
        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 w-full">
          <div className="inline-flex items-center gap-2 bg-white/10 backdrop-blur-sm border border-white/20 rounded-full px-4 py-2 mb-6">
            <span className="w-2 h-2 bg-accent rounded-full animate-pulse" />
            <span className="text-sm text-white/90 tracking-wider">
              {isZh ? '项目案例' : 'Project Portfolio'}
            </span>
          </div>
          <h1 className="text-5xl md:text-6xl lg:text-7xl font-heading font-bold text-white mb-4">
            {isZh ? '成功案例' : 'Success Cases'}
          </h1>
          <p className="text-lg text-gray-200 max-w-xl">
            {isZh
              ? '探索我们在各行业中的专业五金解决方案与项目成果'
              : 'Explore our professional hardware solutions and project achievements across industries'}
          </p>
        </div>
      </section>

      {/* Stats Bar */}
      <section className="bg-primary py-12">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
            {[
              { value: '200+', label: isZh ? '完成项目' : 'Projects Done' },
              { value: '50+', label: isZh ? '服务国家' : 'Countries' },
              { value: '98%', label: isZh ? '客户满意度' : 'Satisfaction' },
              { value: '15+', label: isZh ? '年行业经验' : 'Years Exp.' },
            ].map((stat, i) => (
              <div key={i}>
                <p className="text-3xl md:text-4xl font-bold text-accent mb-2">
                  {stat.value}
                </p>
                <p className="text-gray-400 text-sm tracking-wide">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Filter Bar */}
      <section className="py-10 bg-card-bg sticky top-20 z-20 shadow-sm">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="flex flex-wrap justify-center gap-3">
            {filters.map((filter) => (
              <button
                key={String(filter.key)}
                onClick={() => setActiveFilter(filter.key)}
                className={`px-6 py-2.5 text-sm font-medium tracking-wider transition-all duration-300 cursor-pointer rounded-full ${
                  activeFilter === filter.key
                    ? 'bg-primary text-white shadow-lg scale-105'
                    : 'bg-white text-primary border border-gray-300 hover:border-primary hover:bg-gray-50'
                }`}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Case Grid */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          {filteredCases.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {filteredCases.map((project, index) => {
                const name = getCaseName(project.id);
                const desc = getCaseDescription(project.id);
                const sectorLabel = filters.find((f) => f.key === project.sector)?.label || project.sector;

                return (
                  <div
                    key={project.id}
                    className={`group cursor-pointer bg-gradient-to-br ${sectorColors[project.sector]} rounded-2xl overflow-hidden shadow-sm hover:shadow-xl transition-all duration-500 hover:-translate-y-2 border`}
                    onClick={() => setSelectedCase(project)}
                  >
                    {/* Image */}
                    <div className="relative h-64 overflow-hidden">
                      <Image
                        src={project.image}
                        alt={name}
                        fill
                        className="object-cover group-hover:scale-110 transition-transform duration-700"
                        sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                        quality={85}
                        loading={index >= 3 ? 'lazy' : undefined}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                      <div className="absolute top-4 left-4">
                        <span
                          className={`inline-block px-3 py-1 text-xs font-semibold tracking-wider rounded-full ${sectorBadgeColors[project.sector]}`}
                        >
                          {sectorLabel}
                        </span>
                      </div>
                    </div>

                    {/* Content */}
                    <div className="p-6">
                      <h3 className="text-xl font-heading font-semibold text-primary mb-3 group-hover:text-accent-dark transition-colors">
                        {name}
                      </h3>
                      <p className="text-secondary text-sm leading-relaxed mb-5 line-clamp-3">
                        {desc}
                      </p>
                      <button className="inline-flex items-center text-sm font-medium text-accent-dark group/btn cursor-pointer">
                        <span>{isZh ? '查看详情' : 'View Details'}</span>
                        <svg
                          className="ml-2 w-4 h-4 group-hover/btn:translate-x-1 transition-transform"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M17 8l4 4m0 0l-4 4m4-4H3"
                          />
                        </svg>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-20">
              <svg
                className="w-16 h-16 text-gray-300 mx-auto mb-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                />
              </svg>
              <h3 className="text-lg font-medium text-gray-700 mb-2">
                {isZh ? '该分类暂无案例' : 'No cases in this category'}
              </h3>
              <button
                onClick={() => setActiveFilter(null)}
                className="text-accent-dark font-medium hover:underline cursor-pointer"
              >
                {isZh ? '查看全部案例' : 'View all cases'}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-24 bg-gradient-to-b from-gray-50 to-white">
        <div className="max-w-5xl mx-auto px-6 lg:px-8 text-center">
          <div className="inline-flex items-center gap-2 bg-accent/10 rounded-full px-4 py-2 mb-8">
            <svg
              className="w-5 h-5 text-accent"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
              />
            </svg>
            <span className="text-accent-dark text-sm font-medium">
              {isZh ? '开启您的项目' : 'Start Your Project'}
            </span>
          </div>
          <h2 className="text-4xl md:text-5xl lg:text-6xl font-heading font-bold text-primary mb-6">
            {isZh ? '准备好开始您的项目了吗？' : 'Ready to Start Your Project?'}
          </h2>
          <p className="text-secondary text-lg max-w-2xl mx-auto mb-12">
            {isZh
              ? '无论是商业空间还是住宅项目，我们的专业团队都能为您提供定制化的五金解决方案。'
              : 'From commercial spaces to residential projects, our expert team provides tailored hardware solutions for your needs.'}
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              href="/contact"
              className="inline-flex items-center bg-primary text-white px-10 py-4 text-sm font-semibold tracking-wider hover:bg-secondary transition-all duration-300 cursor-pointer rounded-full hover:shadow-lg hover:shadow-primary/25 group"
            >
              {isZh ? '联系我们' : 'Contact Us'}
              <svg
                className="ml-2 w-4 h-4 group-hover:translate-x-1 transition-transform"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M17 8l4 4m0 0l-4 4m4-4H3"
                />
              </svg>
            </Link>
            <Link
              href="/products"
              className="inline-flex items-center border-2 border-primary text-primary px-10 py-4 text-sm font-semibold tracking-wider hover:bg-primary hover:text-white transition-all duration-300 cursor-pointer rounded-full"
            >
              {isZh ? '浏览产品' : 'Browse Products'}
            </Link>
          </div>
        </div>
      </section>

      {/* Case Detail Modal */}
      {selectedCase && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedCase(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Image */}
            <div className="relative h-72 md:h-96">
              <Image
                src={selectedCase.image}
                alt={getCaseName(selectedCase.id)}
                fill
                className="object-cover rounded-t-2xl"
              />
              <button
                onClick={() => setSelectedCase(null)}
                className="absolute top-4 right-4 w-10 h-10 bg-black/50 backdrop-blur-sm rounded-full flex items-center justify-center text-white hover:bg-black/70 transition-colors cursor-pointer"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
              <div className="absolute bottom-4 left-4">
                <span
                  className={`inline-block px-3 py-1 text-xs font-semibold tracking-wider rounded-full ${sectorBadgeColors[selectedCase.sector]}`}
                >
                  {filters.find((f) => f.key === selectedCase.sector)?.label || selectedCase.sector}
                </span>
              </div>
            </div>

            {/* Modal Content */}
            <div className="p-8">
              <h2 className="text-2xl md:text-3xl font-heading font-bold text-primary mb-4">
                {getCaseName(selectedCase.id)}
              </h2>
              <p className="text-secondary leading-relaxed mb-6">
                {getCaseDescription(selectedCase.id)}
              </p>

              {/* Project Highlights */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
                {[
                  { label: isZh ? '项目规模' : 'Scale', value: isZh ? '大型' : 'Large' },
                  { label: isZh ? '交付周期' : 'Timeline', value: '2-4 ' + (isZh ? '周' : 'weeks') },
                  { label: isZh ? '产品数量' : 'Products', value: '500+' },
                  { label: isZh ? '服务类型' : 'Service', value: isZh ? '全案定制' : 'Full Custom' },
                ].map((item, i) => (
                  <div
                    key={i}
                    className="bg-card-bg rounded-xl p-4 text-center"
                  >
                    <p className="text-xs text-gray-500 mb-1">{item.label}</p>
                    <p className="font-semibold text-primary">{item.value}</p>
                  </div>
                ))}
              </div>

              {/* Modal CTA */}
              <div className="flex flex-col sm:flex-row gap-3">
                <Link
                  href={`/contact?subject=${encodeURIComponent(isZh ? '项目咨询' : 'Project Inquiry')} - ${encodeURIComponent(getCaseName(selectedCase.id))}`}
                  className="flex-1 bg-primary text-white py-3 text-sm font-medium tracking-wider hover:bg-secondary transition-colors cursor-pointer text-center rounded-full"
                >
                  {isZh ? '咨询类似项目' : 'Inquire About Similar Project'}
                </Link>
                <button
                  onClick={() => setSelectedCase(null)}
                  className="px-6 py-3 text-sm font-medium text-gray-600 hover:text-gray-900 transition-colors cursor-pointer"
                >
                  {isZh ? '关闭' : 'Close'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
