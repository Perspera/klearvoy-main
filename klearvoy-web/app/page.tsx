import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import HomeClient from './HomeClient';
import LatestNews from '@/components/home/LatestNews';
import { fetchHomeTiles } from '@/lib/catalog';
import { resolveLang } from '@/lib/lang';
import { dictFor } from '@/lib/locale-dict';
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
 * 文档标题跟 cookie 语言走，和内页一样。爬虫不带 cookie，`resolveLang` 落到 en，
 * SEO 仍是英文（不另做 hreflang）。描述保持英文：搜索摘要不跟界面语言换。
 */
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';

const HOME_DESCRIPTION =
  'Premium hardware furniture manufacturer integrating R&D, design, production and global sales. Durable hinges, handles, slides and wardrobe hardware for commercial and residential spaces.';

export async function generateMetadata(): Promise<Metadata> {
  const lang = resolveLang((await cookies()).get('language')?.value);
  // absolute：根布局的 title.template 是 '%s | Klearvoy'，语言包里的标题已经带品牌名。
  const title = dictFor(lang).home.documentTitle;
  return {
    title: { absolute: title },
    description: HOME_DESCRIPTION,
    openGraph: {
      ...OPEN_GRAPH_SHARED,
      url: SITE_URL,
      title,
      description:
        'Premium hardware furniture manufacturer with 15+ years experience. Durable, functional hardware solutions for offices, hotels, hospitals, schools, and homes.',
    },
    twitter: {
      ...TWITTER_SHARED,
      title,
      description:
        'Premium hardware furniture manufacturer. Durable, functional hardware solutions for commercial and residential spaces.',
    },
  };
}

export default async function HomePage() {
  // 「最新动态」与产品磁贴都在服务端取数，再交给客户端正文。取数失败时新闻区块不渲染，
  // 磁贴退回静态图（`fetchHomeTiles` 返回 []），首页不会空一块。
  const productGroups = await fetchHomeTiles();
  return <HomeClient latestNews={<LatestNews />} productGroups={productGroups} />;
}
