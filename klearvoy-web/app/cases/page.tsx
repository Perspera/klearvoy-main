import type { Metadata } from 'next';
import { Suspense } from 'react';
import { cookies } from 'next/headers';
import CasesClient, { type CaseProject } from './CasesClient';
import CasesSkeleton from './CasesSkeleton';
import { OPEN_GRAPH_SHARED, TWITTER_SHARED } from '../shared-metadata';
import { caseDetailPath, caseTitle, sectorKeys } from '@/lib/cases';
import { resolveLang, type SupportedLang } from '@/lib/lang';
import { dictFor } from '@/lib/locale-dict';
import { fetchApi } from '@/lib/server-api';
import { buildCasesApiPath, parseCaseQuery, type CaseQuery } from '@/lib/cases-query';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';

/** 按 cookie 语言取服务端文案。Next 16 的 cookies() 是异步的。 */
async function currentLang(): Promise<SupportedLang> {
  const store = await cookies();
  return resolveLang(store.get('language')?.value);
}

// canonical **刻意不按 page 生成 per-page canonical**：`/cases?page=2` 与 `/cases` 是同一份内容的
// 分页，各自声明自指 canonical 会让爬虫把它们当成互相竞争的重复内容。分页统一 canonical 到 `/cases`
// （与 `/products` 同口径）。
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

/** 取一个公开端点并解出 `data`（信封里的 `success` 为真）；失败返回 null。 */
async function fetchJson(path: string): Promise<unknown> {
  try {
    const res = await fetchApi(path);
    if (!res.ok) return null;
    const json = await res.json();
    return json?.success ? json.data : null;
  } catch {
    return null;
  }
}

interface CasePageData {
  cases: CaseProject[];
  totalElements: number;
  totalPages: number;
  /** 当前页码（**1 起**；后端回显的 0 起 index 已在此 +1）。 */
  page: number;
  /** 已采用的行业代码。 */
  activeSector: string | null;
  /** 筛选条的行业清单（固定清单 + 服务端去重值）。 */
  sectorOptions: string[];
  error?: string;
}

/**
 * 服务端取数（B13：由"全量拉取 + 客户端筛选"改为**服务端分页 + 筛选下推**）。
 *
 * 为什么这么改：URL 成为唯一状态源（交互走真实导航 → 前进/后退天然可用）、
 * 筛选与分页下推到 DB（不再受全量拉取限制）、首屏 HTML 就是筛选后的结果（可索引、无内容跳动）。
 * 最要紧的一条：**"筛选只作用于当前页"是静默的错误结果**，所以筛选必须与分页一起下推。
 */
async function getCasePageData(query: CaseQuery): Promise<CasePageData> {
  // 筛选项与列表**并行**取：互不依赖，串行会白等一个 RTT。
  // 筛选项是**弱依赖**：后端抖动时退化成空清单（只剩固定清单），而不是把页面拖崩。
  const [sectorsData, listData] = await Promise.all([
    fetchJson('/api/public/cases/sectors'),
    fetchJson(buildCasesApiPath({ page: query.page, sector: query.sector })),
  ]);

  const sectorOptions = sectorKeys(Array.isArray(sectorsData) ? (sectorsData as string[]) : []);
  const empty: CasePageData = {
    cases: [],
    totalElements: 0,
    totalPages: 0,
    page: query.page,
    activeSector: query.sector,
    sectorOptions,
  };

  if (!listData || !Array.isArray((listData as { content?: unknown }).content)) {
    return { ...empty, error: 'Unexpected API response format' };
  }

  const pageData = listData as {
    content: CaseProject[];
    totalElements?: number;
    totalPages?: number;
    number?: number;
  };
  return {
    cases: pageData.content,
    totalElements:
      typeof pageData.totalElements === 'number' ? pageData.totalElements : pageData.content.length,
    totalPages: typeof pageData.totalPages === 'number' ? pageData.totalPages : 1,
    // 后端 `number` 是 0 起 index（Spring Data 页号）；前端 URL 与展示统一 1 起 → 这里 +1。
    page: typeof pageData.number === 'number' ? pageData.number + 1 : query.page,
    activeSector: query.sector,
    sectorOptions,
  };
}

/**
 * 列表页的数据部分。
 *
 * **为什么把它单独拆出来放进页面内的 `<Suspense>`**（同 `/products`，OP-86）：服务端要等后端
 * 取数才吐 HTML，期间不能白屏，所以要有一个骨架兜着；而骨架若放在**段级** `loading.tsx` 里，
 * 那道边界会被**所有子路由继承**，`/cases/[id]` 也套在它下面 —— shell 先以 200 flush，
 * 页面里再调 `notFound()` 就改不动状态码，不存在的案例 URL 全部返回 200（软 404）。
 */
async function CasesContent({ query }: { query: CaseQuery }) {
  const [data, lang] = await Promise.all([getCasePageData(query), currentLang()]);
  const dict = dictFor(lang);

  // 结构化数据：与页面**可见内容**一一对应（分页后只有当前页的条目）。
  // - 面包屑：本页没有可见面包屑，因此**不输出** BreadcrumbList（与既定口径一致）。
  // - CollectionPage + ItemList：只有真的取到案例时才输出 —— 空列表上声明 ItemList
  //   等于告诉搜索引擎"这里有一个列表"，而页面上只有空态。
  const collectionJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: dict.cases.title,
    description: dict.cases.heroSubtitle,
    url: `${SITE_URL}/cases`,
    ...(data.cases.length > 0
      ? {
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: data.cases.length,
            itemListElement: data.cases.map((c, i) => ({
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
      <CasesClient
        cases={data.cases}
        totalElements={data.totalElements}
        totalPages={data.totalPages}
        page={data.page}
        activeSector={data.activeSector}
        sectorOptions={data.sectorOptions}
        fetchError={data.error}
      />
    </>
  );
}

export default async function CasesPage({
  searchParams,
}: {
  // Next 16：searchParams 是 Promise，必须 await。
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  // URL 是**唯一状态源**：解析一次，交给取数子组件。交互（筛选/翻页）走真实导航
  // （`router.push`）改写 URL → 触发服务端重新取数 → 前进/后退天然可用。
  const query = parseCaseQuery(params);

  return (
    <Suspense fallback={<CasesSkeleton />}>
      <CasesContent query={query} />
    </Suspense>
  );
}
