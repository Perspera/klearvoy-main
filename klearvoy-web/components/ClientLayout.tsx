'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';
import BackToTop from '../components/BackToTop';
import CookieConsent from './CookieConsent';
import { NAV_OFFSET_CLASS, hasDarkHero } from '@/lib/navTheme';

const standalonePaths = ['/admin', '/login', '/register'];

interface ClientLayoutProps {
  children: React.ReactNode;
}

export default function ClientLayout({ children }: ClientLayoutProps) {
  const pathname = usePathname();
  const { t } = useTranslation();
  const isStandalone = standalonePaths.some((p) => pathname?.startsWith(p));

  /* 无深色 hero 的页面，导航栏是**实底且 fixed**（见 lib/navTheme.ts），
     内容必须自己让出它的高度，否则首屏被压在导航栏下面——
     /products/[id] 的面包屑只有 py-6=24px，会被 80px 的导航栏盖掉 56px。
     有深色 hero 的页面**不加**：那里的 hero 本来就该顶到导航栏底下。 */
  const needsNavOffset = !isStandalone && !hasDarkHero(pathname);

  return (
    <>
      {!isStandalone && (
        <>
          {/* 键盘用户跳过导航直达主内容：<main id="main-content"> 在下方。
              样式在 globals.css 的 .skip-link（默认移出屏幕，:focus 时固定在左上角）。 */}
          <a
            href="#main-content"
            className="skip-link rounded-2xl bg-white px-4 py-2 text-sm font-medium text-zinc-900 shadow-lg"
          >
            {t('a11y.skipToContent')}
          </a>
          <Navbar />
        </>
      )}
      <main id="main-content" className={needsNavOffset ? NAV_OFFSET_CLASS : undefined}>
        {children}
      </main>
      {!isStandalone && <Footer />}
      <BackToTop />
      {/* OP-39：Cookie 同意横幅（standalone 页不展示，避免遮住表单/后台操作） */}
      {!isStandalone && <CookieConsent />}
    </>
  );
}
