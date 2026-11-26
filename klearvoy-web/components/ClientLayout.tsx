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
  /** 公开案例 / 新闻是否已有条目。缺省 true，单测不探测接口。 */
  casesPublished?: boolean;
  newsPublished?: boolean;
}

export default function ClientLayout({
  children,
  casesPublished = true,
  newsPublished = true,
}: ClientLayoutProps) {
  const pathname = usePathname();
  const { t } = useTranslation();
  const isStandalone = standalonePaths.some((p) => pathname?.startsWith(p));
  /* 后台 layout 自带 <main>。这里再包一层就是两个 main 地标。
     只在 /admin 去掉外层。登录和注册没有内层 main，必须留着，
     否则 globals.css 的 `main :is(input, select, textarea):focus-visible` 套不到输入框。 */
  const omitOuterMain = pathname?.startsWith('/admin') ?? false;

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
          <Navbar casesPublished={casesPublished} newsPublished={newsPublished} />
        </>
      )}
      {omitOuterMain ? (
        children
      ) : (
        <main id="main-content" className={needsNavOffset ? NAV_OFFSET_CLASS : undefined}>
          {children}
        </main>
      )}
      {!isStandalone && <Footer casesPublished={casesPublished} newsPublished={newsPublished} />}
      <BackToTop />
      {/* OP-39：Cookie 同意横幅（standalone 页不展示，避免遮住表单/后台操作） */}
      {!isStandalone && <CookieConsent />}
    </>
  );
}
