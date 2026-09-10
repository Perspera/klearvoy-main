'use client';

import React, { useEffect } from 'react';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';
import { AuthProvider } from '../lib/auth';

interface ProvidersProps {
  children: React.ReactNode;
  initialLang: string;
}

export const Providers: React.FC<ProvidersProps> = ({ children, initialLang }) => {
  // 同步设置语言，确保 SSR 和客户端 hydration 使用相同语言，避免 hydration mismatch
  if (i18n.language !== initialLang) {
    i18n.changeLanguage(initialLang);
  }

  // 运行时切换语言（LanguageSwitcher）不会重新渲染服务端的 <html>，这里把当前语言同步到
  // document.documentElement.lang，否则切到俄语后 lang 仍是 en，影响读屏、断词与翻译提示。
  useEffect(() => {
    const syncHtmlLang = (lng: string) => {
      document.documentElement.lang = lng;
    };
    i18n.on('languageChanged', syncHtmlLang);
    syncHtmlLang(i18n.language);
    return () => {
      i18n.off('languageChanged', syncHtmlLang);
    };
  }, []);

  return (
    <AuthProvider>
      <I18nextProvider i18n={i18n}>
        {children}
      </I18nextProvider>
    </AuthProvider>
  );
};
