import type { Metadata } from 'next';
import HomeClient from './HomeClient';
import LatestNews from '@/components/home/LatestNews';
import { fetchHomeTiles } from '@/lib/catalog';
import { OPEN_GRAPH_SHARED, TWITTER_SHARED } from './shared-metadata';

/**
 * 首页（服务端组件）：只负责 metadata，正文在 HomeClient。
 *
 * 为什么必须拆（与 /about 同一套理由）：正文此前整体是 `'use client'`，而**客户端组件不能导出
 * metadata**，于是首页只能吃根布局的默认 title/description。
 *
 * 需要说清楚的是：**首页今天并不缺 SEO 标签** —— 根布局 `app/layout.tsx` 的默认值本来就是
 * 为首页写的（title.default / description / canonical=SITE_URL / twitter），实测值与下面的
 * 声明完全一致。这一层买到的是另外三件事：
 *   1. **所有权**：以后改根布局不会再连带改掉首页的元数据（现在两者是同一份值）；
 *   2. **服务端渲染能力**：首页要放服务端取数的区块（例如"最新动态"）时，必须有一个服务端页面；
 *   3. 首页可以有自己独立的 JSON-LD / OG 覆盖（当前无需）。
 *
 * 刻意**不**按 cookie 语言本地化 title/description：全站 SEO 口径是"只做 en"
 * （爬虫不带 cookie 永远拿到 en，见《新闻动态页优化-未完成与待决清单》§二-3）。
 * 若将来决定做，语言包里的 `home.heroTitle` / `home.aboutDescription1` 可直接复用。
 */
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';

const HOME_TITLE = 'Klearvoy | Professional Hardware Furniture Solutions';
const HOME_DESCRIPTION =
  'Premium hardware furniture manufacturer integrating R&D, design, production and global sales. Durable hinges, handles, slides and wardrobe hardware for commercial and residential spaces.';

export const metadata: Metadata = {
  // 必须用 absolute：根布局的 title.template 是 '%s | Klearvoy'，直接写字符串会被再包一层，
  // 变成 "… | Klearvoy | Klearvoy"。absolute 表示"就是这一串，别再套模板"。
  title: { absolute: HOME_TITLE },
  description: HOME_DESCRIPTION,
  // openGraph / twitter 与根布局的取值一致，这里显式声明以固定住内页分享卡片的行为；
  // 两块的站级字段都来自共享常量（页面自己写 openGraph 会**整体替换**父级对象）。
  openGraph: {
    ...OPEN_GRAPH_SHARED,
    url: SITE_URL,
    title: HOME_TITLE,
    description:
      'Premium hardware furniture manufacturer with 15+ years experience. Durable, functional hardware solutions for offices, hotels, hospitals, schools, and homes.',
  },
  twitter: {
    ...TWITTER_SHARED,
    title: HOME_TITLE,
    description:
      'Premium hardware furniture manufacturer. Durable, functional hardware solutions for commercial and residential spaces.',
  },
  // alternates 不在这里声明：根布局给的是 canonical=SITE_URL，正是首页要的值；
  // metadata 是逐字段合并，这里省略即继承，避免写出 "/" 与 SITE_URL 的尾斜杠差异。
};

export default async function HomePage() {
  // 「最新动态」与产品磁贴都在服务端取数，再交给客户端正文。取数失败时新闻区块不渲染，
  // 磁贴退回静态图（`fetchHomeTiles` 返回 []），首页不会空一块。
  const productGroups = await fetchHomeTiles();
  return <HomeClient latestNews={<LatestNews />} productGroups={productGroups} />;
}
