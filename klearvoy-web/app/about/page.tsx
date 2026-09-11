import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import AboutClient from './AboutClient';
import { OPEN_GRAPH_SHARED, TWITTER_SHARED } from '../shared-metadata';
import { resolveLang } from '@/lib/lang';
import { dictFor } from '@/lib/locale-dict';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';

// 这一层是**服务端组件**，唯一职责是产出 metadata 与结构化数据（页面正文在 AboutClient）。
//
// 为什么必须拆：本页此前整体是 'use client'，而客户端组件不能导出 metadata，
// 于是 /about 只能用根布局的默认 title/description，并且继承根布局的
// alternates.canonical = SITE_URL —— 也就是内页 canonical 指向首页，
// 等于告诉搜索引擎"本页是首页的副本"（与 sitemap.ts 里给 /about 声明的 priority 0.8 自相矛盾）。
//
// 语言按 cookie 解析：全站本来就是 cookie 驱动的动态渲染（根布局已 await cookies()），
// 实测同一 URL 带 language=zh 时 <html lang="zh"> 且正文为中文，因此这里不引入新的动态化代价。
export async function generateMetadata(): Promise<Metadata> {
  const lang = resolveLang((await cookies()).get('language')?.value);
  const about = dictFor(lang).about;
  // 描述由两段现成译文拼成（heroSubtitle 太短、storyDescription1 太长）：
  // 目的首先是"不再与全站其他页面完全重复"。
  const description = `${about.heroSubtitle}. ${about.storyDescription2}`;

  return {
    title: about.title,
    description,
    // 相对路径经根布局的 metadataBase 解析为 https://www.klearvoy.com/about
    alternates: { canonical: '/about' },
    // openGraph 是**整体替换**而非逐字段合并（见 app/shared-metadata.ts 注释）：
    // 展开共享常量才能既改 og:title、又不丢掉 1200x630 卡片图。
    openGraph: {
      ...OPEN_GRAPH_SHARED,
      url: `${SITE_URL}/about`,
      title: about.title,
      description,
    },
    // twitter 与 openGraph 一样是整体替换：不写这块，分享到 X 会沿用首页文案。
    twitter: {
      ...TWITTER_SHARED,
      title: about.title,
      description,
    },
  };
}

export default async function AboutPage() {
  const lang = resolveLang((await cookies()).get('language')?.value);
  const dict = dictFor(lang);

  // 与 AboutClient 顶部**可见**的面包屑（Home / About Us）逐项对应，且取同一语言的文案，
  // 避免出现"结构化数据说 Home → Products → Contact、页面上根本没有"这类不一致。
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: dict.nav.home, item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: dict.about.title, item: `${SITE_URL}/about` },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <AboutClient />
    </>
  );
}
