/**
 * 新闻动态页（/news）共用的数据层。
 *
 * 抽出来的理由与 `lib/catalog.ts` 相同：这些取值逻辑一旦写错，**错法是静默的**
 * （渲染出字面量 "undefined"、破图、或者把 i18n key 当文案显示给访客），
 * 只有单测能稳定守住。
 *
 * 后端契约：`GET /api/public/news` → `ApiResponse<NewsResponse[]>`，字段形状见下面的
 * `NewsArticle`（**从契约派生，不再手写**）。标题/摘要/正文自 B11 起已从"固定双语列"
 * 迁到 `news_translations`（一行一语言），由服务层批量装载后注入 `translations`，
 * 取值一律走 `lib/translations.ts#pickTranslated`（回退链：请求语言 → en → zh）——
 * 别再退回 `titleEn || title` 的两列写法。
 *
 * 排序口径：**前台不再排序**。后端 `NewsService.getPublished()` 用的是
 * `findByStatusOrderBySortOrderAscCreatedAtDesc`，`sortOrder` 是运营在后台的排序权；
 * 前台曾按 `publishedAt` 重排（还会就地改 state 数组），等于把后台设置丢掉。
 */

import type { Contract, NewsTranslationEntry, Schemas } from './contract';
import { pickTranslated } from './translations';

/**
 * 新闻条目（`GET /api/public/news` 与 `GET /api/public/news/{id}` 的返回体）。
 *
 * **字段名与字段类型来自后端契约**（`NewsResponse`，经 `npm run contract:gen` 生成），
 * **"哪些字段一定在"来自数据库约束**——`V1__baseline.sql` 的 `news_articles` 建表语句里
 * 列 `NOT NULL` 的字段列在第二个类型参数里。契约本身把它们全标成可选，因为
 * `NewsResponse` 上没有 Jakarta 校验注解，springdoc 推不出 `required`。
 *
 * 三处刻意的口径：
 * - **标题/摘要/正文不再是扁平字段**：它们已随 B11 迁到 `news_translations`（一行一语言），
 *   由服务层批量装载后注入 `translations`。取值一律走 `lib/translations.ts#pickTranslated`
 *   （回退链：请求语言 → en → zh），**别再退回 `titleEn || title` 的两列写法**；
 * - **`status` / `version` 不在这个镜像里**。它们确实是后端返回的字段，但公开读接口
 *   只返回 `PUBLISHED`，所以 `status` 恒为同一个值、没有信息量；`version` 是乐观锁令牌、
 *   前台不消费。不声明它们等于声明"前台只消费这些"，后端改它们的名字不会误伤这里。
 * - **可空字段一律 `| null`**（`image`/`publishedAt`/`updatedAt`）：由后端 `@Schema(nullable = true)`
 *   表达，本地不再手写。
 *
 * ⚠️ `translations` 的**值**由 `NewsTranslationEntry` 收窄（`Map<String,X>` 生成
 * `additionalProperties`，其值的 `$ref` 会被生成器降级成全可选 → 必须显式重包）。
 *
 * ⚠️ **不要退回手写 interface**：手写的镜像与后端漂移时没有任何报错，只会在运行时
 * 表现为渲染出字面量 "undefined"。这份镜像此前就漏了 `status`/`version`，
 * 还把 NOT NULL 的 `title`/`category` 写成了可空。
 */
export type NewsArticle = Omit<
  Contract<Schemas['NewsResponse'], 'id' | 'category' | 'featured' | 'sortOrder' | 'createdAt'>,
  'translations'
> & {
  translations: Record<string, NewsTranslationEntry>;
};

/**
 * 详情页路径（OP-09 落地后文章有了独立 URL）。
 *
 * 抽成函数是为了让"列表卡片指向哪里"可被守卫断言，而不是散在 JSX 里：
 * 详情页路由与卡片 href 一旦各写一份字符串，改名时必然漏一处，
 * 而漏了的症状是**列表点进去 404**（页面本身不报错）。
 */
export function newsDetailPath(id: number): string {
  return `/news/${id}`;
}

/**
 * 后台"分类"下拉的固定取值（`app/admin/news/page.tsx` 的 CAT_LABELS）。
 * 与案例页的 SECTOR_ORDER 同一用途：给筛选项一个稳定顺序，
 * 数据里出现清单外的新分类时再追加（见 categoryKeys）。
 */
export const NEWS_CATEGORY_ORDER = ['product', 'exhibition', 'company', 'industry'] as const;

/* 徽章配色不再放在这里：案例页（行业）与新闻页（分类）共用 `@/lib/design` 的 BADGE_STYLE，
   两侧各留一份同值常量就是"改一边忘一边"的漂移源。
   这里原本还有一张 `CATEGORY_STYLES` 表（product=blue / exhibition=amber /
   company=emerald / industry=violet）+ 一个"未知分类落中性灰"的兜底值，2026-09-16
   设计统一批连同 `categoryStyle(category)` 一起删除：全站品牌语言是「zinc 单色 + 黄铜刻线」，
   六彩 pastel 是那套语言里唯一的例外；而分类信息本来就由徽章**文字**承载。
   顺带的结构性收益：配色表消失后，"未知分类渲染出 `className="undefined"`"
   从"靠兜底值防"变成"结构上不可能"——没有查表就没有查不到。 */

/**
 * 文章标题（该语言，回退链见 `lib/translations.ts`）。
 *
 * 为什么不是简单的 `a.translations[lang].title`：译文可能整体缺失（旧数据）或该语言没有行，
 * 那时表达式返回 `undefined`，React 会渲染成空 —— 卡片标题整块消失且没有任何报错。
 * `pickTranslated` 保证**永远返回字符串**，并做"请求语言 → en → zh"的回退。
 * "只有空格"也视为缺失（后台容易误输入空格），`draft` 视同不存在。
 */
export function articleTitle(article: NewsArticle, lang: string): string {
  return pickTranslated(article.translations, lang, 'title');
}

/** 文章摘要。 */
export function articleSummary(article: NewsArticle, lang: string): string {
  return pickTranslated(article.translations, lang, 'summary');
}

/** 文章正文（渲染时保留换行）。 */
export function articleBody(article: NewsArticle, lang: string): string {
  return pickTranslated(article.translations, lang, 'content');
}

/**
 * 取日期串（`publishedAt` 优先，缺失时退回 `createdAt`）。
 *
 * 只返回**原始 ISO 串**，不在这里做格式化：格式化必须走 `lib/format.ts` 的
 * `formatDate()`（它按 UTC 解释日期部分，避免服务端与访客浏览器差一天）。
 */
export function articleDateValue(article: NewsArticle): string | null {
  // 逐项判定而不是 `publishedAt || createdAt`：后台可能出现 `publishedAt = '   '`，
  // 它对 `||` 是真值，会挡住后面本该生效的 createdAt。
  for (const value of [article.publishedAt, article.createdAt]) {
    if (typeof value === 'string' && value.trim() !== '') return value;
  }
  return null;
}

/** 后端返回的分类串；缺失或空白视为"无分类"。 */
export function articleCategory(article: NewsArticle): string {
  return (article.category ?? '').trim();
}

/** 是否有可用封面图（空串会让 <Image src=""> 渲染成破图）。 */
export function articleHasImage(article: NewsArticle): boolean {
  return (article.image ?? '').trim() !== '';
}

/**
 * 分类标签。
 *
 * i18next 在 key 缺失时**返回 key 本身**（这里会返回 "news.categories.xxx"），
 * 所以不能直接 `t(...)` 就用 —— 那会把 key 字面量渲染给访客。
 * 清单外的分类退回原始代码（`logistics` → `Logistics`）。
 */
export function categoryLabel(category: string, translate: (key: string) => string): string {
  if (!category) return '';
  const key = `news.categories.${category}`;
  const translated = translate(key);
  if (translated !== key) return translated;
  return category.charAt(0).toUpperCase() + category.slice(1);
}

/* `categoryStyle(category)` 已删除：它按分类查表返回配色，而配色表已收敛为唯一一个值，
   于是这个函数会变成"接一个参数、忽略它、永远返回同一个常量"——留着比删掉更容易误导
   （下一个人会以为改它能让分类各自着色）。调用方直接用 CATEGORY_BADGE_STYLE。 */

/**
 * 筛选项：固定顺序的 4 个分类 + 数据里额外出现的分类。
 *
 * 只用固定清单的后果是：后台新增一个分类后，前台既没有它的筛选项，
 * 也无法把列表收窄到它（案例页修过同一个缺陷）。
 */
/**
 * 筛选项：固定顺序的分类 + **服务端去重清单**里多出来的分类。
 *
 * ⚠️ **入参是服务端给的去重清单，不是当前页的数据**（B13）：公开列表已改服务端分页，
 * 从当前页派生会让筛选项随翻页变化、后台新增的分类静默消失。
 * 清单来自 `GET /api/public/news/categories`。
 */
export function categoryKeys(distinctCategories: readonly string[]): string[] {
  const known = NEWS_CATEGORY_ORDER as readonly string[];
  const fromServer = distinctCategories.map((key) => key.trim()).filter(Boolean);
  return [...NEWS_CATEGORY_ORDER, ...Array.from(new Set(fromServer.filter((key) => !known.includes(key))))];
}

/**
 * 精选文章：取**后端顺序里的第一篇**（= sortOrder 最小的那篇）。
 *
 * 后台每篇都能勾"精选"。多篇被勾选时，精选位只放第一篇（它就是运营排在最前面的那条），
 * 其余在卡片上显示"精选"徽章 —— 否则后台的勾选会被静默吞掉。
 */
export function featuredArticle(articles: NewsArticle[]): NewsArticle | null {
  return articles.find((article) => Boolean(article.featured)) ?? null;
}
