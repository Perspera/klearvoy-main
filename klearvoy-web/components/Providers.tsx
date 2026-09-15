'use client';

import React, { useEffect } from 'react';
import { I18nextProvider } from 'react-i18next';
import { MotionConfig } from 'framer-motion';
import { ensureI18n, type LocaleResources } from '../i18n';
import { isRtl } from '../lib/lang';
import { AuthProvider } from '../lib/auth';

interface ProvidersProps {
  children: React.ReactNode;
  initialLang: string;
  resources: LocaleResources;
}

export const Providers: React.FC<ProvidersProps> = ({ children, initialLang, resources }) => {
  // 用服务端加载好的「当前语言 + en 回退」资源初始化 i18n 单例（同步、无异步加载 → 首屏即正确语言、无闪烁）。
  // 同时保证 SSR/CSR hydration 使用同一语言，避免 mismatch。
  const i18n = ensureI18n(resources, initialLang);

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
