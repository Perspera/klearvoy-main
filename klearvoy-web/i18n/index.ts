'use client';

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en';
import zh from './locales/zh';
import ru from './locales/ru';
import es from './locales/es';
import pt from './locales/pt';
import ar from './locales/ar';
import he from './locales/he';
import pl from './locales/pl';
import sr from './locales/sr';
import uk from './locales/uk';

i18n
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      zh: { translation: zh },
      ru: { translation: ru },
      es: { translation: es },
      pt: { translation: pt },
      ar: { translation: ar },
      he: { translation: he },
      pl: { translation: pl },
      sr: { translation: sr },
      uk: { translation: uk },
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
