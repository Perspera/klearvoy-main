'use client';

import React from 'react';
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

  return (
    <AuthProvider>
      <I18nextProvider i18n={i18n}>
        {children}
      </I18nextProvider>
    </AuthProvider>
  );
};
