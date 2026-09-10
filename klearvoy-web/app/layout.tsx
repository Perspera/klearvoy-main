import React from 'react';
import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import './globals.css';
import { Providers } from '../components/Providers';
import ClientLayout from '../components/ClientLayout';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';
const GA_ID = process.env.NEXT_PUBLIC_GA_ID || '';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FFFFFF' },
    { media: '(prefers-color-scheme: dark)', color: '#171717' },
  ],
};

export const metadata: Metadata = {
  // ===== 基础 SEO =====
  title: {
    default: 'Klearvoy | Professional Hardware Furniture Solutions',
    template: '%s | Klearvoy',
  },
  description:
    'Premium hardware furniture manufacturer integrating R&D, design, production and global sales. Durable hinges, handles, slides and wardrobe hardware for commercial and residential spaces.',
  keywords: [
    'hardware furniture',
    'furniture hardware',
    'wardrobe hardware',
    'cabinet handles',
    'furniture hinges',
    'drawer slides',
    'furniture fittings',
    'hardware manufacturer China',
    'office furniture hardware',
    'hotel furniture hardware',
    'custom hardware solutions',
    'Klearvoy',
    '五金家具',
    '家具五金',
    '衣柜五金',
  ],
  authors: [{ name: 'Klearvoy', url: SITE_URL }],
  generator: 'Klearvoy',
  applicationName: 'Klearvoy Hardware',

  // ===== URL 信息 =====
  metadataBase: new URL(SITE_URL),
  // 全站只有一套 URL（语言由客户端 cookie/localStorage 切换），不存在 /en、/zh 路由，
  // 因此不声明 languages alternates —— 指向不存在路径会污染索引。
  alternates: {
    canonical: SITE_URL,
  },

  // ===== Robots =====
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },

  // ===== Open Graph =====
  openGraph: {
    type: 'website',
    locale: 'en_US',
    alternateLocale: 'zh_CN',
    url: SITE_URL,
    siteName: 'Klearvoy Hardware',
    title: 'Klearvoy | Professional Hardware Furniture Solutions',
    description:
      'Premium hardware furniture manufacturer with 15+ years experience. Durable, functional hardware solutions for offices, hotels, hospitals, schools, and homes.',
    images: [
      {
        // 真实 1200x630 卡片图：原先是 2024x1130、1.1MB 的 PNG，却按 1200x630 声明（尺寸与比例都不符）
        url: '/assets/images/og/klearvoy-og.jpg',
        width: 1200,
        height: 630,
        alt: 'Klearvoy Hardware Furniture Solutions',
      },
    ],
  },

  // ===== Twitter Card =====
  twitter: {
    card: 'summary_large_image',
    site: '@klearvoy',
    creator: '@klearvoy',
    title: 'Klearvoy | Professional Hardware Furniture Solutions',
    description:
      'Premium hardware furniture manufacturer. Durable, functional hardware solutions for commercial and residential spaces.',
    images: ['/assets/images/og/klearvoy-og.jpg'],
  },

  // ===== 其他 =====
  category: 'business',
  classification: 'Manufacturing',

  // ===== 图标 =====
  icons: {
    icon: '/favicon.ico',
    shortcut: '/favicon.ico',
    apple: '/assets/images/hero/office-logo.png',
  },

  // ===== 验证 =====
  verification: {
    // 用户可在此添加 Google Search Console / Bing 等验证码
    // google: 'your-google-verification-code',
    // yandex: 'your-yandex-code',
  },

  // ===== 其他 meta =====
  other: {
    'format-detection': 'telephone=yes',
    'apple-mobile-web-app-capable': 'yes',
    'apple-mobile-web-app-status-bar-style': 'black-translucent',
    'apple-mobile-web-app-title': 'Klearvoy',
    'msapplication-TileColor': '#C4A484',
    'msapplication-config': '/browserconfig.xml',
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const langCookie = cookieStore.get('language')?.value;
  const lang = langCookie === 'zh' ? 'zh' : 'en';

  return (
    <html lang={lang} suppressHydrationWarning>
      <head>
        <meta name="google" content="notranslate" />
        {GA_ID && (
          <>
            <script async src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} />
            <script
              suppressHydrationWarning
              dangerouslySetInnerHTML={{
                __html: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID}');`,
              }}
            />
          </>
        )}
        <script
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `window.__NEXT_LANGUAGE__ = "${lang}";`,
          }}
        />
        {/* DNS 预取 & 预连接（性能优化也利于 SEO） */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* JSON-LD 结构化数据 */}

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'Organization',
              '@id': `${SITE_URL}/#organization`,
              name: 'Klearvoy',
              url: SITE_URL,
              logo: `${SITE_URL}/assets/images/hero/office-logo.png`,
              description:
                'Premium hardware furniture manufacturer integrating R&D, design, production and global sales.',
              foundingDate: '2010',
              founders: [{ '@type': 'Person', name: 'Klearvoy Team' }],
              contactPoint: {
                '@type': 'ContactPoint',
                telephone: '+86-198-7859-9413',
                contactType: 'sales',
                email: 'info@klearvoy.com',
                availableLanguage: ['English', 'Chinese'],
              },
              address: {
                '@type': 'PostalAddress',
                streetAddress: 'Block B, No.168, Yihe Industrial Zone, Lishui Town',
                addressLocality: 'Foshan',
                addressRegion: 'Guangdong',
                addressCountry: 'CN',
              },
              sameAs: [
                'https://www.linkedin.com/company/klearvoy',
                'https://twitter.com/klearvoy',
              ],
              numberOfEmployees: {
                '@type': 'QuantitativeValue',
                minValue: 100,
                maxValue: 500,
              },
            }),
          }}
        />

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'WebSite',
              '@id': `${SITE_URL}/#website`,
              url: SITE_URL,
              name: 'Klearvoy Hardware Furniture',
              description:
                'Professional hardware furniture solutions for commercial and residential spaces.',
              publisher: { '@id': `${SITE_URL}/#organization` },
              inLanguage: ['en', 'zh'],
              potentialAction: {
                '@type': 'SearchAction',
                target: {
                  '@type': 'EntryPoint',
                  urlTemplate: `${SITE_URL}/products?search={search_term_string}`,
                },
                'query-input': 'required name=search_term_string',
              },
            }),
          }}
        />

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'BreadcrumbList',
              itemListElement: [
                {
                  '@type': 'ListItem',
                  position: 1,
                  name: 'Home',
                  item: SITE_URL,
                },
                {
                  '@type': 'ListItem',
                  position: 2,
                  name: 'Products',
                  item: `${SITE_URL}/products`,
                },
                {
                  '@type': 'ListItem',
                  position: 3,
                  name: 'Contact',
                  item: `${SITE_URL}/contact`,
                },
              ],
            }),
          }}
        />
      </head>
      <body>
        <Providers initialLang={lang}>
          <ClientLayout>{children}</ClientLayout>
        </Providers>
      </body>
    </html>
  );
}
