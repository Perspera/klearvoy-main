import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

const SITE_URL = process.env.PUBLIC_SITE_URL || 'https://www.klearvoy.com';

export default defineConfig({
  site: SITE_URL,
  output: 'static',
  trailingSlash: 'always',
  integrations: [
    preact(),
    sitemap({
      filter: (page) => !/\/(admin|login|register|item)(\/|$)/.test(page),
      i18n: {
        defaultLocale: 'en',
        locales: {
          en: 'en',
          zh: 'zh-CN',
          ru: 'ru',
          es: 'es',
          pt: 'pt',
          ar: 'ar',
          he: 'he',
          pl: 'pl',
          sr: 'sr',
          uk: 'uk',
        },
      },
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
