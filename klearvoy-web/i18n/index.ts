'use client';

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en';
import zh from './locales/zh';

i18n
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      zh: { translation: zh },
    },
    lng: typeof window !== 'undefined'
      ? (() => {
          const cookieMatch = document.cookie.match(/(?:^|;\s*)language=([^;]*)/);
          return cookieMatch ? cookieMatch[1] : localStorage.getItem('language') || 'en';
        })()
      : 'en',
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
  });

export default i18n;
