import React from 'react';

/**
 * 深色 CTA 带（样卡 v4 `.cta-band`）。
 * 只负责版式；标题、说明和按钮文案由调用方传入已有 i18n，不写死样卡假数据。
 */
export default function CtaBand({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <section className="cta-band px-6 py-section lg:px-8">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 sm:flex-row sm:flex-wrap sm:items-center">
        <div>
          <h2 className="mb-2 text-h2 text-white md:text-h2-lg">{title}</h2>
          <p className="max-w-xl text-white/70">{subtitle}</p>
        </div>
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap">
          {children}
        </div>
      </div>
    </section>
  );
}
