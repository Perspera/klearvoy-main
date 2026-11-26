import React from 'react';
import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { Inter, Noto_Sans_SC, Plus_Jakarta_Sans, Sora } from 'next/font/google';
import './globals.css';
import { Providers } from '../components/Providers';
import { loadLocale } from '../i18n/loadLocale';
import ClientLayout from '../components/ClientLayout';
import GoogleAnalytics from '../components/GoogleAnalytics';
import { JsonLdScript } from '../components/JsonLd';
import { resolveLang, isRtl } from '../lib/lang';
import { sectionHasPublished } from '../lib/published-sections';
import { OPEN_GRAPH_SHARED, TWITTER_SHARED } from './shared-metadata';

// 青砚 · Celadon Ink：Sora 负责展示与 UI，Noto Sans SC 负责正文与中文。
// next/font 自托管，构建期下载，运行时不再请求字体服务。
// Inter 仍加载：Sora 没有西里尔，Noto Sans SC 没有阿语/希伯来语，ru/uk/sr/ar/he 靠它回退。
const sora = Sora({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sora',
  display: 'swap',
});

const notoSansSC = Noto_Sans_SC({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-noto-sc',
  display: 'swap',
  // 中文切片很大，避免和 Sora 抢首屏预加载；缺字时先落到后面的字体栈。
  preload: false,
  adjustFontFallback: false,
});

const inter = Inter({
  subsets: ['latin', 'latin-ext', 'cyrillic'],
  variable: '--font-inter',
  display: 'swap',
  preload: false,
});

// 只给后台工作台用。前台展示仍走 Sora，这里不改 --font-display / --font-body。
// preload 关掉，公开页不引用这个家族，就不会抢首屏下载。
const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jakarta',
  display: 'swap',
  preload: false,
});

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';
const GA_ID = process.env.NEXT_PUBLIC_GA_ID || '';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  // 只声明浅色：站点没有深色模式实现（无 .dark / dark: / prefers-color-scheme 媒体查询），
  // 若声明 dark，深色系统的手机浏览器会把地址栏/状态栏染成 #12161A，与页面浅色主体割裂。
  // 真要做深色模式时，再成组补 token 变体并把这里改回双声明。
  themeColor: '#F3F6F8',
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
  /**
   * 全站只有一套 URL（语言由客户端 cookie/localStorage 切换），不存在 /en、/zh 路由，
   * 因此**不声明** `languages` alternates —— 指向不存在路径会污染索引。
   *
   * **SEO 只做 en（OP-23 的拍板口径）**：`lib/lang.ts` 的 `DEFAULT_LANG = 'en'`，
   * 而爬虫不带 cookie，所以它们拿到的永远是英文页面（`html lang="en"` + 英文 title/description）。
   * zh 及其余 9 种语言对搜索引擎**不可见**，这是有意接受的取舍：
   * 要做多语言 SEO 需要 `/[lang]/` 真实路由 + hreflang + 各自的 canonical（OP-38），
   * 那会改动全部现有路由与所有内链，按当前市场优先级不值得。
   *
   * ⚠️ 这条口径与 `lib/seo.test.ts` 的守卫是**双向**的：一旦真的加了 `/[lang]/` 路由，
   * 守卫会要求同时补上 hreflang —— 免得"加了路由却忘了声明"这种半成品上线。
   */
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
  // type / siteName / locale / images 来自 app/shared-metadata.ts：页面自己写 openGraph 时
  // 会整体覆盖父级对象，共享常量是让子页面既能改 og:title、又不丢卡片图的唯一稳妥做法。
  openGraph: {
    ...OPEN_GRAPH_SHARED,
    url: SITE_URL,
    title: 'Klearvoy | Professional Hardware Furniture Solutions',
    description:
      'Premium hardware furniture manufacturer with 15+ years experience. Durable, functional hardware solutions for offices, hotels, hospitals, schools, and homes.',
  },

  // ===== Twitter Card =====
  // 与 openGraph 同一套理由：内页写 twitter 时会整体替换，所以站级字段抽到共享常量里，
  // 内页只需覆盖 title / description（见 app/shared-metadata.ts 的 TWITTER_SHARED）。
  twitter: {
    ...TWITTER_SHARED,
    title: 'Klearvoy | Professional Hardware Furniture Solutions',
    description:
      'Premium hardware furniture manufacturer. Durable, functional hardware solutions for commercial and residential spaces.',
  },

  // ===== 其他 =====
  category: 'business',
  classification: 'Manufacturing',

  // ===== 图标 =====
  // apple-touch-icon 走 App Router 的文件约定 app/apple-icon.png（180x180，与 logo.svg 同一套正式稿），
  // 与 app/favicon.ico 是同一套约定。这里**不**再写 icons.apple：那会再生成一条
  // <link rel="apple-touch-icon">，与文件约定抢同一个位置（此前它指向的是横版场景照）。
  icons: {
    icon: '/favicon.ico',
    shortcut: '/favicon.ico',
  },

  // ===== 其他 meta =====
  other: {
    'format-detection': 'telephone=yes',
    'apple-mobile-web-app-capable': 'yes',
    'apple-mobile-web-app-status-bar-style': 'black-translucent',
    'apple-mobile-web-app-title': 'Klearvoy',
    'msapplication-TileColor': '#4F7F72',
    // OP-55：msapplication-config 引用的 /browserconfig.xml 在 public/ 不存在（404），已移除
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  // 语言白名单收敛在 lib/lang.ts：必须与 i18n/locales、LanguageSwitcher 完全一致。
  // 此前只映射 zh/en，导致其余 8 种语言的访客每次刷新都被 Providers 降级回英文。
  const lang = resolveLang(cookieStore.get('language')?.value);

  // D7：只加载「当前语言 + en 回退」两个语言包（其余 9 个不会进首屏 JS bundle）。
  // 加载结果作为 resources 经 Providers 交给客户端 i18n 同步初始化 —— 首屏即正确语言、无英文闪烁。
  const [activeMod, fallbackMod, casesPublished, newsPublished] = await Promise.all([
    loadLocale(lang),
    loadLocale('en'),
    sectionHasPublished('/api/public/cases?page=0&size=1'),
    sectionHasPublished('/api/public/news?page=0&size=1'),
  ]);

  return (
    // dir 属性（OP-29）：ar/he 用户此前看到的是 LTR 布局下的 RTL 文字。
    // SSR 按 cookie 输出，客户端切换由 Providers 的 languageChanged 监听同步。
    <html lang={lang} dir={isRtl(lang) ? 'rtl' : 'ltr'} className={`${sora.variable} ${notoSansSC.variable} ${inter.variable} ${jakarta.variable}`} suppressHydrationWarning>
      <head>
        <meta name="google" content="notranslate" />
        {/* OP-39：GA 注入改由 CookieConsent 同意门控（此前页面加载即注入、无同意机制） */}
        {GA_ID && <GoogleAnalytics gaId={GA_ID} />}
        {/*
          OP-87：这里原有 `window.__NEXT_LANGUAGE__` 的内联 <script>，已删除。两个原因：
          ① 它**全仓只写不读**，是死代码——真正干活的首屏语言注入是下面 `<html lang>` 的取值
             与 Providers 的 `initialLang` + `resources`，跟这个全局没有关系；
          ② 它是 dev 下 404 那条 React 警告（`Encountered a script tag while rendering React
             component`）的**唯一来源**。React 只在 `isScriptDataBlock(props)` 为假时才警告，
             而该判定对**没有 type 属性**的 <script> 返回假、对下面两个 `application/ld+json`
             返回真——所以删掉它之后，根布局里不再有任何会触发该警告的脚本。
          ⚠️ 别再加回来：再加一个不带 type 的内联 <script>，那条警告立刻复发。
        */}
        {/* JSON-LD 结构化数据 */}

        <JsonLdScript
          data={{
            '@context': 'https://schema.org',
            '@type': 'Organization',
            '@id': `${SITE_URL}/#organization`,
            name: 'Klearvoy',
            url: SITE_URL,
            logo: `${SITE_URL}/assets/images/hero/office-logo.png`,
            description:
              'Premium hardware furniture manufacturer integrating R&D, design, production and global sales.',
            foundingDate: '2010',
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
          }}
        />

        <JsonLdScript
          data={{
            '@context': 'https://schema.org',
            '@type': 'WebSite',
            '@id': `${SITE_URL}/#website`,
            url: SITE_URL,
            name: 'Klearvoy Hardware Furniture',
            description:
              'Professional hardware furniture solutions for commercial and residential spaces.',
            publisher: { '@id': `${SITE_URL}/#organization` },
            // OP-55：此前只写 ['en','zh']，与实际支持的 10 语言不符
            inLanguage: [
              'en', 'zh', 'ru', 'es', 'pt', 'ar', 'he', 'pl', 'sr', 'uk',
            ],
            // /products 读取 ?search=（见 app/products/page.tsx），超长关键字会提示、不截断。
            // 因此恢复 SearchAction，target 为 `${SITE_URL}/products?search={search_term_string}`。
            // 参数名保持 search，与列表查询对齐。
            potentialAction: {
              '@type': 'SearchAction',
              target: {
                '@type': 'EntryPoint',
                urlTemplate: `${SITE_URL}/products?search={search_term_string}`,
              },
              'query-input': 'required name=search_term_string',
            },
          }}
        />

        {/* BreadcrumbList 由具体页面按各自真实可见的面包屑输出（目前只在产品详情页）。
            这里原先对所有页面都输出「Home → Products → Contact」，而 /about、/news、/cases
            等页面并没有这条面包屑，属于结构化数据与可见内容不一致。 */}

        {/* 禁用 JS 的兜底：入场动画（framer-motion）的初始态是内联的 opacity:0，
            它是**服务端渲染出来的**，脚本不可用时不会被移除 —— 结果是正文整块不可见
            （实测关于我们页 6 处、首页 7 处、产品列表页 15 处，其中产品列表页最严重：
            页头在、15 张产品卡全部不可见）。这里让带 data-reveal 的包裹层在无脚本时
            直接可见、且不做位移。 */}
        <noscript
          dangerouslySetInnerHTML={{
            __html: '<style>[data-reveal]{opacity:1!important;transform:none!important}</style>',
          }}
        />
      </head>
      <body>
        <Providers
          initialLang={lang}
          resources={{ [lang]: { translation: activeMod.default }, en: { translation: fallbackMod.default } }}
        >
          <ClientLayout casesPublished={casesPublished} newsPublished={newsPublished}>{children}</ClientLayout>
        </Providers>
      </body>
    </html>
  );
}
