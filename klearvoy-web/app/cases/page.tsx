import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import CasesClient, { type CaseProject } from './CasesClient';
import { OPEN_GRAPH_SHARED, TWITTER_SHARED } from '../shared-metadata';
import { caseDetailPath, caseTitle } from '@/lib/cases';
import { resolveLang, type SupportedLang } from '@/lib/lang';
import { dictFor } from '@/lib/locale-dict';
import { fetchApi } from '@/lib/server-api';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';

/** 按 cookie 语言取服务端文案。Next 16 的 cookies() 是异步的。 */
async function currentLang(): Promise<SupportedLang> {
  const store = await cookies();
  return resolveLang(store.get('language')?.value);
}

export async function generateMetadata(): Promise<Metadata> {
  const t = dictFor(await currentLang()).cases;
  return {
    title: t.title,
    description: t.heroSubtitle,
    alternates: { canonical: '/cases' },
    openGraph: {
      ...OPEN_GRAPH_SHARED,
      url: `${SITE_URL}/cases`,
      title: t.title,
      description: t.heroSubtitle,
    },
    // twitter 与 openGraph 一样是整体替换：不写这块，分享到 X 会沿用首页文案。
    twitter: {
      ...TWITTER_SHARED,
      title: t.title,
      description: t.heroSubtitle,
    },
  };
}

/**
 * 案例列表取数。
 *
 * 为什么放在服务端：此前整页是客户端组件、在 useEffect 里取数，于是**首屏 HTML 里没有
 * 任何案例内容** —— 对"案例展示"这种以内容为卖点、且 sitemap 标了 priority 0.8 的页面，
 * 等于把可索引的正文全部留在了客户端。现在列表在服务端取好、随首屏一起下发。
 *
 * 与 /products 保持同一口径（详见 app/products/page.tsx 的注释）：cache:'no-store'，
 * 让"后台改案例 → 前台立即生效"。案例体量小（后台单页 20 条），没有引入缓存的必要。
 *
 * 失败时不抛异常：返回空数组 + 失败标记，由客户端渲染错误态并提供原地重试 ——
 * 与 /products 的"错误态 + 联系 CTA"是同一套降级策略。
 */
async function getCases(): Promise<{ cases: CaseProject[]; failed: boolean }> {
  try {
    const res = await fetchApi('/api/public/cases');
    if (!res.ok) return { cases: [], failed: true };
    const json = await res.json();
    if (json.success && Array.isArray(json.data)) {
      return { cases: json.data as CaseProject[], failed: false };
    }
    return { cases: [], failed: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch cases';
    console.error('Failed to fetch cases:', message);
    return { cases: [], failed: true };
  }
}

export default async function CasesPage() {
  // 语言与取数并行：两者互不依赖，串行会白等一个来回。
  const [{ cases, failed }, lang] = await Promise.all([getCases(), currentLang()]);
  const dict = dictFor(lang);

  // 结构化数据：与页面可见内容一一对应。
  // - 面包屑：本页没有可见面包屑，因此**不输出** BreadcrumbList（与 app/layout.tsx 里
  //   "BreadcrumbList 由具体页面按各自真实可见的面包屑输出"的既定口径一致）。
  // - CollectionPage + ItemList：只有真的取到案例时才输出 —— 空列表上声明 ItemList
  //   等于告诉搜索引擎"这里有一个列表"，而页面上只有空态。
  //   条目带 `url`（OP-09 之后案例有了详情页）与按语言的标题；标题走 `lib/cases.ts`，
  //   与卡片显示的是同一套回退口径（此前这里内联了同样的三元表达式，是漂移源）。
  const collectionJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: dict.cases.title,
    description: dict.cases.heroSubtitle,
    url: `${SITE_URL}/cases`,
    ...(cases.length > 0
      ? {
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: cases.length,
            itemListElement: cases.map((c, i) => ({
              '@type': 'ListItem',
              position: i + 1,
              name: caseTitle(c, lang),
              url: `${SITE_URL}${caseDetailPath(c.id)}`,
              ...(c.image ? { image: c.image } : {}),
            })),
          },
        }
      : {}),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionJsonLd) }} />
      <CasesClient initialCases={cases} initialError={failed} />
    </>
  );
}
