import Image from 'next/image';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { ArrowRight, DocumentDuplicate } from '@/components/icons';
import { formatDate } from '@/lib/format';
import { resolveLang } from '@/lib/lang';
import { dictFor } from '@/lib/locale-dict';
import { unoptimizeImage } from '@/lib/image-optimization';
import { articleDateValue, articleHasImage, articleSummary, articleTitle, newsDetailPath, type NewsArticle } from '@/lib/news';
import { fetchApi } from '@/lib/server-api';

/**
 * 首页「最新动态」区块（OP-25）。
 *
 * **为什么是服务端组件**：这一块的内容要出现在首屏 HTML 里才有意义（否则和放在
 * `/news` 页没区别）。首页此前整体是客户端组件，正文只能在 `useEffect` 里取数 ——
 * 那会让"最新动态"在首屏 HTML 里完全不存在。`app/page.tsx` 拆出服务端层正是为了这个
 * （见那里的注释第 2 条），本组件通过 prop 插槽传给 `HomeClient` 渲染在页面中部。
 *
 * **为什么取前 3 条而不是按日期排序**：后端 `NewsService.getPublished()` 用的是
 * `findByStatusOrderBySortOrderAscCreatedAtDesc` —— `sortOrder` 是运营在后台的排序权。
 * 前台按 `publishedAt` 重排会把运营的设置丢掉（`lib/news.ts` 记了这次教训），
 * 所以这里**原样取前 3 条**。
 *
 * **空数据 / 取数失败一律不渲染整个区块**（拍板结论）：首页不出现"暂无动态"这种占位。
 * 后台一发新闻首页就自动出现，后端挂掉时首页照常 —— 代价是这个区块"看不见摸不着"，
 * 所以它有一条组件测试专门守这两种情况（`LatestNews.test.tsx`）。
 *
 * 缓存口径与 /news、/cases、/products 一致：`no-store`（后台发新闻 → 前台立即生效）。
 * 触发重新评估的条件：首页 QPS 高到这次回源成为瓶颈，或该接口 P95 明显变慢。
 *
 * 卡片链接指向文章详情页 `/news/<id>`（OP-09 落地后改的）。此前指向 `/news` 列表页，
 * 因为那时公开单条接口还没做、没有详情页可指；现在有了，指向列表页反而多绕一步。
 */
export default async function LatestNews() {
  const store = await cookies();
  const lang = resolveLang(store.get('language')?.value);

  const articles = await getLatestNews();
  // 空/失败 → 整个区块不渲染（见文件头注释）
  if (articles.length === 0) return null;

  const dict = dictFor(lang);

  return (
    <section className="py-section bg-white">
      <div className="max-w-7xl mx-auto px-6 lg:px-8">
        <div className="mb-12 flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="flex items-center gap-3 text-caption font-medium uppercase tracking-[0.2em] text-zinc-500 mb-3">
              <span aria-hidden="true" className="inline-block h-px w-8 bg-accent" />
              {dict.nav.news}
            </p>
            <h2 className="text-h2 md:text-h2-lg text-zinc-900 mb-4">
              {dict.latestNews.title}
            </h2>
            <p className="text-zinc-500 leading-relaxed">{dict.latestNews.subtitle}</p>
          </div>
          <Link
            href="/news"
            className="group inline-flex shrink-0 items-center gap-2 rounded-2xl text-sm font-semibold text-accent-deep transition-colors hover:text-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-deep focus-visible:ring-offset-2"
          >
            {dict.latestNews.viewAll}
            <ArrowRight size={16} className="group-hover:translate-x-1 rtl:group-hover:-translate-x-1 transition-transform" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
          {articles.map((article) => {
            const title = articleTitle(article, lang);
            const summary = articleSummary(article, lang);
            const iso = articleDateValue(article);
            const dateText = formatDate(iso, lang);

            return (
              <article
                key={article.id}
                className="group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-white transition-[border-color,box-shadow] duration-300 hover:border-accent hover:shadow-[var(--shadow-md)] focus-within:border-accent focus-within:shadow-[var(--shadow-md)]"
              >
                {/* 覆盖式链接：整卡可点、键盘可达，标题仍是真 <h3>（与案例页/新闻页同一套做法） */}
                <Link
                  href={newsDetailPath(article.id)}
                  aria-label={title}
                  className="absolute inset-0 z-10 rounded-2xl focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-zinc-900"
                />
                <div className="relative h-48 w-full overflow-hidden bg-zinc-50">
                  {articleHasImage(article) ? (
                    <Image
                      src={article.image as string}
                      alt={title}
                      fill
                      className="object-cover transition-transform duration-500 group-hover:scale-105"
                      sizes="(min-width: 768px) 33vw, 100vw"
                      quality={85}
                      loading="lazy"
                      /* 远程图（OSS）是否跳过优化：与 ProductCard 同一口径，统一走
                         lib/image-optimization 的单一开关（OP-67），见 ProductCard 那里的注释 */
                      unoptimized={unoptimizeImage(article.image as string)}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <DocumentDuplicate size={40} className="text-zinc-300" />
                    </div>
                  )}
                </div>
                <div className="flex flex-1 flex-col p-6">
                  {dateText !== '' && (
                    <time className="mb-2 block text-xs text-zinc-500">{dateText}</time>
                  )}
                  <h3 className="mb-2 text-lg font-semibold text-zinc-900 line-clamp-2">{title}</h3>
                  {summary !== '' && (
                    <p className="text-sm leading-relaxed text-zinc-600 line-clamp-2">{summary}</p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/**
 * 取首页要展示的 3 条新闻。
 *
 * 失败一律返回空数组（不抛）：首页是流量最大的页面，一个次要区块的取数失败
 * 绝不能让整页 500。返回空数组的后果只是这个区块不渲染。
 */
async function getLatestNews(): Promise<NewsArticle[]> {
  const LIMIT = 3;
  try {
    const res = await fetchApi('/api/public/news');
    if (!res.ok) return [];
    const json = await res.json();
    if (json.success && Array.isArray(json.data)) {
      // 不排序：后端已按 sortOrder（运营排序权）返回，见文件头注释
      return (json.data as NewsArticle[]).slice(0, LIMIT);
    }
    return [];
  } catch {
    return [];
  }
}
