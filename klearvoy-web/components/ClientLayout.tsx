'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';
import BackToTop from '../components/BackToTop';
import CookieConsent from './CookieConsent';

const standalonePaths = ['/admin', '/login', '/register'];

interface ClientLayoutProps {
  children: React.ReactNode;
}

export default function ClientLayout({ children }: ClientLayoutProps) {
  const pathname = usePathname();
  const { t } = useTranslation();
  const isStandalone = standalonePaths.some((p) => pathname?.startsWith(p));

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
      <main id="main-content">{children}</main>
      {!isStandalone && <Footer />}
      <BackToTop />
      {/* OP-39：Cookie 同意横幅（standalone 页不展示，避免遮住表单/后台操作） */}
      {!isStandalone && <CookieConsent />}
    </>
  );
}
