/**
 * 跨页面共享的 metadata 片段。
 *
 * 为什么必须抽成共享常量：Next 对 metadata 是**浅层合并** —— 只要某个页面自己写了 `openGraph`，
 * 父级 layout 的整个 `openGraph` 对象会被**整体覆盖**（不是逐字段合并）。因此 /about 这类页面
 * 一旦要自定义 og:title，就必须把 images / siteName / type 一并带上，
 * 否则 OG 卡片图会静默消失（页面看起来没问题，分享出去的卡片却没有图）。
 *
 * 同理，`twitter` 也是**整块替换**：内页只写了 `openGraph` 而没写 `twitter` 时，
 * 分享到 X/Twitter 会沿用根布局的标题与描述（也就是"分享产品页，卡片却写着首页的文案"）。
 * 所以内页必须与 openGraph 成对地设置 `twitter`，两个片段都从本文件取。
 *
 * Next 官方文档 generate-metadata「Merging → Overwriting fields」给的正是
 * app/layout.js 与 app/about/page.js 共享 openGraphImage 的例子，此处照此实现。
 */
import type { Metadata } from 'next';

export const OPEN_GRAPH_SHARED = {
  type: 'website',
  siteName: 'Klearvoy Hardware',
  locale: 'en_US',
  alternateLocale: 'zh_CN',
  images: [
    {
      // 真实 1200x630 卡片图：原先是 2024x1130、1.1MB 的 PNG，却按 1200x630 声明（尺寸与比例都不符）
      url: '/assets/images/og/klearvoy-og.jpg',
      width: 1200,
      height: 630,
      alt: 'Klearvoy Hardware Furniture Solutions',
    },
  ],
} satisfies NonNullable<Metadata['openGraph']>;

/**
 * 与 openGraph 成对使用的 Twitter 卡片片段：只放**站级常量**，
 * 逐页不同的 title / description 由各页的 generateMetadata 自己拼。
 */
export const TWITTER_SHARED = {
  card: 'summary_large_image',
  site: '@klearvoy',
  creator: '@klearvoy',
  images: ['/assets/images/og/klearvoy-og.jpg'],
} satisfies NonNullable<Metadata['twitter']>;
