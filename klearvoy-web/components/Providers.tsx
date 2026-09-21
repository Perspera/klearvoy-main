'use client';

import React, { useEffect } from 'react';
import { I18nextProvider } from 'react-i18next';
import { MotionConfig } from 'framer-motion';
import { createRequestI18n, ensureClientI18n, type LocaleResources } from '../i18n';
import { isRtl } from '../lib/lang';
import { AuthProvider } from '../lib/auth';

interface ProvidersProps {
  children: React.ReactNode;
  initialLang: string;
  resources: LocaleResources;
}

export const Providers: React.FC<ProvidersProps> = ({ children, initialLang, resources }) => {
  // i18n 实例按运行环境分流（本文件是 'use client'，但**在 SSR 期间也会执行**）：
  //
  // - **SSR**：每请求新建一个**独立实例**（`createRequestI18n`）。原因是模块单例的
  //   `i18n.language` 是进程级可变状态，而一个 Node 进程并发服务多个请求——请求 B 的
  //   `changeLanguage` 会改写请求 A 正在用的语言，导致 A 渲染成别人的语言（实测 dev 约 3%）。
  //   请求级实例互不共享可变状态，彻底消除并发面。
  // - **浏览器**：仍用模块单例（`ensureClientI18n`）。一个标签页只有一个用户、一次一种语言，
  //   单例天然正确；且 LanguageSwitcher 切语言改的正是它。
  //
  // 两者都经 `I18nextProvider` 用 React context 下发，因此所有 `useTranslation()` 调用点
  // **零改动**即自动读到"本次请求/本标签页"的实例（react-i18next 17 的实例解析优先级：
  // props → I18nContext → 模块级全局）。
  //
  // `typeof window === 'undefined'` 是 SSR 判据（客户端组件在 SSR 期间同样执行）；
  // 语义与 `process.env.NEXT_RUNTIME === 'nodejs'` 等价，这里取前者（标准做法）。
  const i18n =
    typeof window === 'undefined'
      ? createRequestI18n(resources, initialLang) // SSR：请求级实例，互不干扰
      : ensureClientI18n(resources, initialLang); // 浏览器：标签页级单例

  // 运行时切换语言（LanguageSwitcher）不会重新渲染服务端的 <html>，这里把当前语言同步到
  // document.documentElement.lang，否则切到俄语后 lang 仍是 en，影响读屏、断词与翻译提示。
  // OP-29：同步 dir（ar/he → rtl），切换语言时布局随之镜像——SSR 首屏由 root layout 按 cookie 输出。
  useEffect(() => {
    const syncHtmlLang = (lng: string) => {
      document.documentElement.lang = lng;
      document.documentElement.dir = isRtl(lng) ? 'rtl' : 'ltr';
    };
    i18n.on('languageChanged', syncHtmlLang);
    syncHtmlLang(i18n.language);
    return () => {
      i18n.off('languageChanged', syncHtmlLang);
    };
  }, []);

  return (
    <AuthProvider>
      {/* reducedMotion="user" 让所有 framer-motion 组件自动遵守系统的"减少动效"设置：
          位移/布局动画被跳过（直接落到终态），只保留透明度过渡。
          此前只有首页用 useReducedMotion() 手动处理，/about 完全没有 —— globals.css 里的
          @media (prefers-reduced-motion) 只能关掉 CSS animation，关不掉 framer-motion 的内联动画。
          放在这里而不是逐页面处理，是为了让"新增页面默认就是对的"。 */}
      <MotionConfig reducedMotion="user">
        <I18nextProvider i18n={i18n}>
          {children}
        </I18nextProvider>
      </MotionConfig>
    </AuthProvider>
  );
};
