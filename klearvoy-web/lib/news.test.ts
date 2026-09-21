import { describe, expect, it } from 'vitest';
import {
  articleBody,
  articleCategory,
  articleDateValue,
  articleHasImage,
  articleSummary,
  articleTitle,
  categoryKeys,
  categoryLabel,
  featuredArticle,
  NEWS_CATEGORY_ORDER,
  newsDetailPath,
  type NewsArticle,
} from './news';

/**
 * 只想补几个字段时用它兜上其余必填项，避免每个用例都写一遍。
 *
 * 默认值取**空串 / 空对象 / `false` / `0`** 而不是编造内容：取值函数（`pickTranslated` 的
 * `?? ''`、`articleDateValue` 的"逐项判空串"）对"空值"与"字段缺失"的处理一致，
 * 所以补默认值不改变断言的含义。`createdAt` 特意用**空串**而不是一个真日期——
 * `articleDateValue` 在 `publishedAt` 缺失时会回退到它，给个真日期会让
 * "两个都没有时返回 null"那条用例失效。
 *
 * ⚠️ 结尾的 `as` 是**有意**的：`NewsArticle` 现在从契约派生，类型层面承诺
 * "NOT NULL 的列一定在、一定是字符串"；但运行时这些值来自
 * `json.data as NewsArticle[]` —— 那是**类型断言、不是校验**。
 * 下面有几条用例要守的恰恰是取值函数对"三种缺失形态"（`''` / `null` / 不传）
 * 一律兜住（这是取值函数的职责，不是 DTO 的），所以夹具必须能喂进类型不允许的值。
 * 键名仍受检查（字段名拼错会红），只放开值的类型。
 */
const a = (fields: Partial<Record<keyof NewsArticle, unknown>>): NewsArticle =>
  ({
    id: 1,
    translations: {},
    category: '',
    featured: false,
    sortOrder: 0,
    createdAt: '',
    ...fields,
  }) as NewsArticle;

/**
 * 造一份**已校对**的译文映射：`tr({ zh: { title: '新闻' }, en: { title: 'News' } })`。
 *
 * ⚠️ 取值口径是**严格白名单**（只有显式 `reviewStatus: 'reviewed'` 可读），缺了它这些
 * 夹具会被当成"未校对"而不可读——那不是在测回退链，而是测错了东西。需要测 draft 的
 * 用例（见下方"draft 译文视同不存在"）请直接写对象字面量。
 */
const tr = (
  byLang: Record<string, Record<string, string | null>>
): Record<string, Record<string, string | null>> =>
  Object.fromEntries(
    Object.entries(byLang).map(([lang, entry]) => [lang, { ...entry, reviewStatus: 'reviewed' }])
  );

/**
 * 新闻动态页的数据层（本轮回归）。
 *
 * 守的是"改了会静默出错、肉眼很难发现"的几件事：
 * 1. 取值的回退链（旧实现 `a.titleEn || a.title` 两侧都空时渲染出空标题且不报错；
 *    现在名称/摘要/正文都在 `translations` 里，回退链是"请求语言 → en → zh"）；
 * 2. 空串封面图会渲染成破图；
 * 3. 未知分类会让徽章配色变成 `className="... undefined"`，也会把 i18n key 当文案显示；
 * 4. 精选位取的是**后端顺序**里的第一篇（前台不得重排）。
 */

describe('articleTitle / articleSummary / articleBody（按语言取值 + 回退链）', () => {
  it('按语言取对应字段', () => {
    const article = a({
      translations: tr({
        zh: { title: '新闻', summary: '摘要' },
        en: { title: 'News', summary: 'Summary' },
      }),
    });
    expect(articleTitle(article, 'zh')).toBe('新闻');
    expect(articleTitle(article, 'en')).toBe('News');
    // 没有 ru 行 → 回退 en（回退链见 lib/translations.ts）
    expect(articleTitle(article, 'ru')).toBe('News');
    expect(articleSummary(article, 'zh')).toBe('摘要');
    expect(articleSummary(article, 'en')).toBe('Summary');
  });

  it('zh-CN / zh-TW / ZH 都按中文侧处理', () => {
    const article = a({ translations: tr({ zh: { title: '新闻' }, en: { title: 'News' } }) });
    expect(articleTitle(article, 'zh-CN')).toBe('新闻');
    expect(articleTitle(article, 'zh-TW')).toBe('新闻');
    expect(articleTitle(article, 'ZH')).toBe('新闻');
  });

  it('有请求语言的译文行 → 显示该语言（旧的两列口径做不到）', () => {
    const article = a({
      translations: tr({ zh: { title: '新闻' }, en: { title: 'News' }, ru: { title: 'Новости' } }),
    });
    expect(articleTitle(article, 'ru')).toBe('Новости');
    expect(articleTitle(article, 'es')).toBe('News');
  });

  it('中文缺失时英文侧回退（旧实现会渲染 undefined）', () => {
    expect(articleTitle(a({ translations: tr({ en: { title: 'News' } }) }), 'zh')).toBe('News');
    expect(articleTitle(a({ translations: tr({ zh: { title: '' }, en: { title: 'News' } }) }), 'zh')).toBe('News');
    expect(articleTitle(a({ translations: tr({ zh: { title: null }, en: { title: 'News' } }) }), 'zh')).toBe('News');
  });

  it('英文缺失时中文侧回退', () => {
    expect(articleTitle(a({ translations: tr({ zh: { title: '新闻' }, en: { title: '' } }) }), 'en')).toBe('新闻');
    expect(articleTitle(a({ translations: tr({ zh: { title: '新闻' }, en: { title: null } }) }), 'en')).toBe('新闻');
    expect(articleTitle(a({ translations: tr({ zh: { title: '新闻' } }) }), 'en')).toBe('新闻');
  });

  it('两侧都空时返回空串，绝不是字面量 "undefined"', () => {
    for (const lang of ['zh', 'en', 'ru']) {
      const title = articleTitle(a({}), lang);
      expect(title).toBe('');
      expect(title).not.toBe('undefined');
      expect(title).not.toBe('null');
    }
    expect(articleBody(a({}), 'en')).toBe('');
    expect(articleSummary(a({}), 'en')).toBe('');
  });

  it('去掉首尾空白，"只有空格"视为缺失', () => {
    expect(articleTitle(a({ translations: tr({ zh: { title: '  新闻  ' }, en: { title: 'News' } }) }), 'zh')).toBe(
      '新闻'
    );
    expect(articleTitle(a({ translations: tr({ zh: { title: '   ' }, en: { title: 'News' } }) }), 'zh')).toBe('News');
    expect(articleTitle(a({ translations: tr({ zh: { title: '  ' }, en: { title: '  ' } }) }), 'zh')).toBe('');
  });

  it('正文按语言取，两侧都有值时互不干扰', () => {
    const article = a({ translations: tr({ zh: { content: '中文正文' }, en: { content: 'English body' } }) });
    expect(articleBody(article, 'zh')).toBe('中文正文');
    expect(articleBody(article, 'en')).toBe('English body');
  });

  it('draft 译文视同不存在（回退到下一语言）', () => {
    const article = a({
      translations: {
        zh: { title: '新闻', reviewStatus: 'draft' },
        en: { title: 'News', reviewStatus: 'reviewed' },
      },
    });
    expect(articleTitle(article, 'zh')).toBe('News');
  });

  it('缺 reviewStatus 的译文视同不存在（严格白名单）', () => {
    // 后端漏填 / 字段被裁剪 / 旧数据：一律不可读，回退到下一语言。
    expect(articleTitle(a({ translations: { zh: { title: '新闻' } } }), 'zh')).toBe('');
  });
});

describe('articleDateValue（发布时间优先，缺失回退创建时间）', () => {
  it('publishedAt 优先', () => {
    expect(articleDateValue(a({ publishedAt: '2026-04-20T10:00:00', createdAt: '2026-01-01T00:00:00' }))).toBe(
      '2026-04-20T10:00:00'
    );
  });

  it('publishedAt 缺失或空串时回退 createdAt', () => {
    expect(articleDateValue(a({ publishedAt: null, createdAt: '2026-01-01T00:00:00' }))).toBe('2026-01-01T00:00:00');
    expect(articleDateValue(a({ publishedAt: '   ', createdAt: '2026-01-01T00:00:00' }))).toBe('2026-01-01T00:00:00');
  });

  it('两个都没有时返回 null（调用方不渲染 <time>）', () => {
    expect(articleDateValue(a({}))).toBeNull();
    expect(articleDateValue(a({ publishedAt: null, createdAt: null }))).toBeNull();
  });
});

describe('articleCategory / articleHasImage', () => {
  it('分类缺失或空白视为无分类', () => {
    expect(articleCategory(a({ category: ' product ' }))).toBe('product');
    expect(articleCategory(a({ category: null }))).toBe('');
    expect(articleCategory(a({ category: '  ' }))).toBe('');
  });

  it('空串封面图视为无图（<Image src=""> 会渲染成破图）', () => {
    expect(articleHasImage(a({ image: 'https://x/a.png' }))).toBe(true);
    expect(articleHasImage(a({ image: '' }))).toBe(false);
    expect(articleHasImage(a({ image: '   ' }))).toBe(false);
    expect(articleHasImage(a({ image: null }))).toBe(false);
    expect(articleHasImage(a({}))).toBe(false);
  });
});

describe('categoryLabel（未知分类不得把 i18n key 渲染给访客）', () => {
  const fakeT = (key: string) => (key === 'news.categories.product' ? '产品发布' : key);

  it('已翻译的分类直接用译文', () => {
    expect(categoryLabel('product', fakeT)).toBe('产品发布');
  });

  it('清单外的分类退回原始代码并首字母大写，不泄漏 key 字面量', () => {
    const label = categoryLabel('logistics', fakeT);
    expect(label).toBe('Logistics');
    expect(label).not.toContain('news.categories');
  });

  it('空分类返回空串', () => {
    expect(categoryLabel('', fakeT)).toBe('');
  });
});

// 徽章配色的断言已移到 lib/design.test.ts：配色表连同 categoryStyle() 一起删除了
// （设计统一批把徽章降为单色系），配色值现在由 lib/design.ts 的 BADGE_STYLE 单一提供，
// 案例页与新闻页共用同一个常量。

describe('categoryKeys（固定顺序 + 数据里的新分类）', () => {
  it('没有额外分类时就是固定清单', () => {
    expect(categoryKeys([])).toEqual([...NEWS_CATEGORY_ORDER]);
  });

  it('数据里出现清单外的新分类时自动补上（否则前台无法收窄到它）', () => {
    const keys = categoryKeys([a({ category: 'product' }), a({ id: 2, category: 'logistics' })]);
    expect(keys.slice(0, NEWS_CATEGORY_ORDER.length)).toEqual([...NEWS_CATEGORY_ORDER]);
    expect(keys).toContain('logistics');
    expect(keys.filter((k) => k === 'logistics')).toHaveLength(1);
  });

  it('忽略空分类，且不重复', () => {
    const keys = categoryKeys([a({ category: '' }), a({ id: 2, category: null }), a({ id: 3, category: 'company' })]);
    expect(keys).toEqual([...NEWS_CATEGORY_ORDER]);
  });
});

describe('featuredArticle（取后端顺序里的第一篇）', () => {
  it('取数组里第一个 featured，不做任何重排', () => {
    const first = a({ id: 9, featured: true, publishedAt: '2026-01-01T00:00:00' });
    const second = a({ id: 2, featured: true, publishedAt: '2026-06-01T00:00:00' });
    expect(featuredArticle([first, second])?.id).toBe(9);
  });

  it('没有精选时返回 null（精选区整块不渲染）', () => {
    expect(featuredArticle([a({}), a({ id: 2 })])).toBeNull();
    expect(featuredArticle([])).toBeNull();
  });

  it('featured 为 null/undefined 时不误判', () => {
    expect(featuredArticle([a({ featured: null }), a({ id: 2, featured: undefined })])).toBeNull();
  });
});

describe('newsDetailPath（列表卡片 / 首页区块 / sitemap 共用的唯一路径口径）', () => {
  it('形如 /news/<id>', () => {
    expect(newsDetailPath(1)).toBe('/news/1');
    expect(newsDetailPath(11)).toBe('/news/11');
  });

  it('反证：不是列表页本身（卡片曾指向 /news，点进去原地打转）', () => {
    expect(newsDetailPath(7)).not.toBe('/news');
    expect(newsDetailPath(7).startsWith('/news/')).toBe(true);
  });
});
