/**
 * 新闻动态页（/news）共用的数据层。
 *
 * 抽出来的理由与 `lib/catalog.ts` 相同：这些取值逻辑一旦写错，**错法是静默的**
 * （渲染出字面量 "undefined"、破图、或者把 i18n key 当文案显示给访客），
 * 只有单测能稳定守住。
 *
 * 后端契约：`GET /api/public/news` → `ApiResponse<NewsResponse[]>`。字段名与
 * `NewsResponse.java` 一一对应，**中文字段是主语言**（`title`/`summary`/`content`），
 * 英文是可选副语言（`titleEn`/`summaryEn`/`contentEn`）。
 * 注意后端可以返回 `null`（例如只填了中文标题），因此这里全部按可空处理。
 *
 * 排序口径：**前台不再排序**。后端 `NewsService.getPublished()` 用的是
 * `findByStatusOrderBySortOrderAscCreatedAtDesc`，`sortOrder` 是运营在后台的排序权；
 * 前台曾按 `publishedAt` 重排（还会就地改 state 数组），等于把后台设置丢掉。
 */

export interface NewsArticle {
  id: number;
  /** 中文（后端主语言） */
  title?: string | null;
  titleEn?: string | null;
  summary?: string | null;
  summaryEn?: string | null;
  content?: string | null;
  contentEn?: string | null;
  category?: string | null;
  image?: string | null;
  featured?: boolean | null;
  sortOrder?: number | null;
  publishedAt?: string | null;
  createdAt?: string | null;
  /** 详情页的 `Article.dateModified` 用它；后端 `NewsResponse.updatedAt` 一直在返回。 */
  updatedAt?: string | null;
}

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

/** 是否中文侧：`zh` / `zh-CN` / `zh-TW` 都按中文处理。 */
function isZhLang(lang: string): boolean {
  return lang.toLowerCase().startsWith('zh');
}

/**
 * 中英双向回退并去掉首尾空白。
 *
 * 为什么不是简单的 `a.titleEn || a.title`：两侧都可能缺失，那时表达式返回 `undefined`，
 * React 会渲染成空 —— 卡片标题整块消失且没有任何报错。这里保证**永远返回字符串**。
 * "只有空格"也视为缺失（后台容易误输入空格）。
 */
function pickText(zh: string | null | undefined, en: string | null | undefined, lang: string): string {
  const zhText = (zh ?? '').trim();
  const enText = (en ?? '').trim();
  return isZhLang(lang) ? zhText || enText : enText || zhText;
}

/** 文章标题。两侧都空时返回空串（不是字面量 "undefined"）。 */
export function articleTitle(article: NewsArticle, lang: string): string {
  return pickText(article.title, article.titleEn, lang);
}

/** 文章摘要。 */
export function articleSummary(article: NewsArticle, lang: string): string {
  return pickText(article.summary, article.summaryEn, lang);
}

/** 文章正文（渲染时保留换行）。 */
export function articleBody(article: NewsArticle, lang: string): string {
  return pickText(article.content, article.contentEn, lang);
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
export function categoryKeys(articles: NewsArticle[]): string[] {
  const fromData = Array.from(new Set(articles.map(articleCategory).filter(Boolean)));
  const known = NEWS_CATEGORY_ORDER as readonly string[];
  return [...NEWS_CATEGORY_ORDER, ...fromData.filter((key) => !known.includes(key))];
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
