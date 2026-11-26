import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import SeriesProducts from './SeriesProducts';
import { JsonLdScript } from '@/components/JsonLd';
import CtaBand from '@/components/layout/CtaBand';
import { OPEN_GRAPH_SHARED, TWITTER_SHARED } from '../../shared-metadata';
import type { ProductResponse } from '@/lib/api';
import { findSeriesByKey, productDisplayName, seriesDisplayName, seriesKeyFromGroup, type SeriesItem } from '@/lib/catalog';
import { pickTranslated } from '@/lib/translations';
import { resolveLang, type SupportedLang } from '@/lib/lang';
import { dictFor } from '@/lib/locale-dict';
import {
  buildSeriesProductsApiPath,
  parsePageParam,
  seriesPageHref,
  seriesPageOverflowTarget,
} from '@/lib/series-products';
import { fetchApi } from '@/lib/server-api';

/**
 * 系列落地页 `/series/<slug>`（OP-24）。
 *
 * 为什么需要它：`/products?series=one-bar` 是一个**筛选参数页**——查询串不同但路径相同，
 * 搜索引擎只认 `/products` 这一个 URL，系列永远无法被单独收录；页面标题也只能是"我们的产品"。
 * 系列页把同一批产品搬到独立路径上，给出自己的 title/description/canonical 与 ItemList，
 * 于是"1-Bar Handle Series"可以作为一个词条被检索到。
 *
 * **为什么路由挂在 `/series/` 而不是 `/products/<slug>`**：`app/products/[id]` 是一个
 * 动态段，`/products/one-bar` 会先落进它、再因为 `Number('one-bar')` 是 NaN 而 404。
 * 两个同级动态段（`[id]` 与 `[slug]`）在同一个路径层级上无法共存。守卫见
 * `lib/series-page.test.ts`。
 *
 * **本段下不要放 `loading.tsx`**（OP-86 的教训）：段级 loading 会形成 Suspense 边界并罩住
 * 子路由，shell 先以 200 flush，页面里的 `notFound()` 随后就改不动状态码——不存在的系列
 * 会变成"内容是对的、状态码 200"的软 404。
 */

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';

/** 按 cookie 语言取服务端文案。Next 16 的 cookies() 是异步的。 */
async function currentLang(): Promise<SupportedLang> {
  const store = await cookies();
  return resolveLang(store.get('language')?.value);
}

async function fetchJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetchApi(path);
    if (!res.ok) return null;
    const json = await res.json();
    if (json.success && json.data !== undefined) return json.data as T;
    return null;
  } catch {
    return null;
  }
}

/**
 * 系列字典（GET /api/series，后端 permitAll）。
 *
 * 用 React 的 `cache()` 而不是模块级变量：`generateMetadata` 与页面正文都要用它，
 * 各取一次就是两次接口调用。`cache()` 的作用域是**单次请求**，不会像模块级 promise
 * 那样把结果带到下一个请求（`lib/catalog.ts` 的 `seriesPromise` 是浏览器端的，那边可以）。
 */
const getSeriesList = cache(async function getSeriesList(): Promise<SeriesItem[]> {
  return (await fetchJson<SeriesItem[]>('/api/series')) ?? [];
});

interface SeriesProductPage {
  products: ProductResponse[];
  /** 该系列的产品总数（不是当前页条数）。 */
  totalElements: number;
  totalPages: number;
  /** 当前页码（**1 起**；后端回显的 0 起 index 已在此 +1）。 */
  page: number;
}

/**
 * 该系列的一页产品。按 `seriesId` 精确查（后端自 OP-71 起支持）。
 *
 * 与 `/products` 同一口径：URL `?page=` 是 1 起，请求里的 `page`/`size` 由
 * `buildSeriesProductsApiPath` 产生（size 固定，不接受调用方随便填的大数）。
 * 后端 `QueryGuard` 再夹一次。这里读 `totalElements` / `totalPages`，不再把各页拼成全量——
 * 拼全量时一旦某一页短于请求的 size 就会停，总数和卡片对不上，页码也没有地方放。
 */
async function getSeriesProductPage(seriesId: number, page: number): Promise<SeriesProductPage> {
  const data = await fetchJson<{
    content?: ProductResponse[];
    totalElements?: number;
    totalPages?: number;
    number?: number;
  }>(buildSeriesProductsApiPath(seriesId, page));

  const content = Array.isArray(data?.content) ? data.content : [];
  return {
    products: content,
    totalElements: typeof data?.totalElements === 'number' ? data.totalElements : content.length,
    totalPages: typeof data?.totalPages === 'number' ? data.totalPages : content.length > 0 ? 1 : 0,
    page: typeof data?.number === 'number' ? data.number + 1 : page,
  };
}

/** 按 URL 键找系列；找不到返回 null（由调用方决定 404）。 */
async function resolveSeries(slug: string): Promise<SeriesItem | null> {
  return findSeriesByKey(await getSeriesList(), slug);
}

/**
 * canonical 用**系列自己的 key**（slug 优先、没有才回退中文名）而不是请求里的 slug：
 * 旧数据可能没有 slug，链接里带的是中文名（`/series/1条形`），而字典补上 slug 后同一个系列
 * 会有两个可访问 URL。canonical 归一化到稳定键上，避免同一内容被收录两次。
 */
function canonicalKey(series: SeriesItem): string {
  return seriesKeyFromGroup(series);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const series = await resolveSeries(slug);
  // 找不到时**不在这里 notFound()**：metadata 与页面各调一次，在这里抛会让错误路径重复一遍；
  // 由页面正文统一 notFound()（Next 16 的元数据是流式化的，在这里 notFound 也不会改状态码）。
  if (!series) return {};

  const lang = await currentLang();
  const dict = dictFor(lang);
  const name = seriesDisplayName(series, lang);
  const description =
    pickTranslated(series.translations, lang, 'description') ||
    dict.seriesPage.metaDescription.replace('{{series}}', name);

  return {
    title: name,
    description,
    alternates: { canonical: `/series/${encodeURIComponent(canonicalKey(series))}` },
    openGraph: {
      ...OPEN_GRAPH_SHARED,
      url: `${SITE_URL}/series/${encodeURIComponent(canonicalKey(series))}`,
      title: name,
      description,
    },
    // twitter 与 openGraph 一样是整体替换：不写这块，分享到 X 会沿用首页文案。
    twitter: {
      ...TWITTER_SHARED,
      title: name,
      description,
    },
  };
}

export default async function SeriesPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  // Next 16：searchParams 是 Promise，必须 await。页码是 URL 上的唯一列表状态。
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const [{ slug }, rawParams] = await Promise.all([params, searchParams]);
  const requestedPage = parsePageParam(rawParams.page);
  // 语言与系列字典互不依赖，并行取；产品要等拿到 seriesId 之后才能查。
  const [series, lang] = await Promise.all([resolveSeries(slug), currentLang()]);

  if (!series) notFound();

  const dict = dictFor(lang);
  const name = seriesDisplayName(series, lang);
  const key = canonicalKey(series);
  const data = await getSeriesProductPage(series.id, requestedPage);
  // 越界页（`?page=99`）后端回空 content、页号原样回显。纠正到末页，避免「第 99 页 + 空列表」。
  // totalPages 为 0 时不跳：这个系列本来就没有产品。redirect 不能放进 fetchJson 的 try 里。
  const overflow = seriesPageOverflowTarget(data.page, data.totalPages);
  if (overflow !== null) {
    redirect(seriesPageHref(key, overflow));
  }
  const products = data.products;
  const count = data.totalElements;
  const description =
    pickTranslated(series.translations, lang, 'description') ||
    dict.seriesPage.metaDescription.replace('{{series}}', name);

  // 面包屑结构化数据：与页面可见的面包屑一一对应（Home / Products / 系列名），
  // 文案按 cookie 语言取，避免与可见文案不一致。
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: dict.productDetail.home, item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: dict.nav.products, item: `${SITE_URL}/products` },
      {
        '@type': 'ListItem',
        position: 3,
        name,
        item: `${SITE_URL}/series/${encodeURIComponent(key)}`,
      },
    ],
  };

  // ItemList 只列**当前页**可见的产品（与 /news、/cases 同一口径）：分页之后声明
  // 全系列条数、页面上却只有这一页，两边对不上。空列表不出 ItemList。
  const itemListJsonLd =
    products.length > 0
      ? {
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name,
          numberOfItems: products.length,
          itemListElement: products.map((p, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            // 第 7 个消费点：这里曾**绕过** `productDisplayName` 自己写取名逻辑
            // （`lang === 'zh' ? nameCn || nameEn : nameEn || nameCn`），与本页其它地方、
            // 与详情页/列表页的口径是两套实现。产品名已迁到 translations，收敛回唯一原语。
            name: productDisplayName(p, lang),
            url: `${SITE_URL}/products/${p.id}`,
          })),
        }
      : null;

  return (
    <>
      <JsonLdScript data={breadcrumbJsonLd} />
      {itemListJsonLd && <JsonLdScript data={itemListJsonLd} />}

      <div className="min-h-dvh bg-[var(--surface)]">
        <section className="bg-white">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            {/* 面包屑 — 与上面输出的 BreadcrumbList JSON-LD 一一对应 */}
            <nav aria-label={dict.a11y.breadcrumb} className="py-6 text-body-sm text-zinc-600">
              <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <li>
                  <Link
                    href="/"
                    className="rounded-2xl underline-offset-4 transition-colors hover:text-ink hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2"
                  >
                    {dict.productDetail.home}
                  </Link>
                </li>
                <li aria-hidden="true" className="text-zinc-300">
                  /
                </li>
                <li>
                  <Link
                    href="/products"
                    className="rounded-2xl underline-offset-4 transition-colors hover:text-ink hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2"
                  >
                    {dict.nav.products}
                  </Link>
                </li>
                <li aria-hidden="true" className="text-zinc-300">
                  /
                </li>
                <li aria-current="page" className="text-ink">
                  {name}
                </li>
              </ol>
            </nav>

            <header className="mb-8 border-b border-[var(--border-soft)] pb-6">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div className="min-w-0">
                  <span aria-hidden="true" className="mb-4 block h-[3px] w-9 rounded-full bg-accent" />
                  <h1 className="text-h1 text-ink">{name}</h1>
                  <p className="mt-3 max-w-2xl text-body leading-relaxed text-[var(--slate)]">{description}</p>
                </div>
                {count > 0 && (
                  <p className="shrink-0 text-sm tabular-nums text-zinc-600">
                    {dict.seriesPage.productCount.replace('{{count}}', String(count))}
                  </p>
                )}
              </div>
            </header>

            {products.length > 0 ? (
              <div className="pb-16">
                <SeriesProducts
                  products={products}
                  lang={lang}
                  page={data.page}
                  totalPages={data.totalPages}
                  seriesKey={key}
                />
              </div>
            ) : (
              <div className="mx-auto mb-16 max-w-xl rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] px-8 py-10 text-center">
                <h2 className="mb-3 text-h4 text-ink">{dict.seriesPage.empty}</h2>
                <p className="mb-6 text-body-sm leading-relaxed text-[var(--slate)]">{dict.seriesPage.emptyHint}</p>
                <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
                  <Link href="/products" className="btn-primary">
                    {dict.seriesPage.backToAll}
                  </Link>
                  <Link href="/contact" className="btn-secondary">
                    {dict.home.contactCTA.button}
                  </Link>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 与 /products 同一套收尾 CTA：系列页也是"看货"页面，看完了就该有下一步 */}
        <CtaBand title={dict.home.contactCTA.title} subtitle={dict.home.contactCTA.subtitle}>
          <Link href="/contact" className="btn-secondary w-full sm:w-auto">
            {dict.home.contactCTA.button}
          </Link>
        </CtaBand>
      </div>
    </>
  );
}
