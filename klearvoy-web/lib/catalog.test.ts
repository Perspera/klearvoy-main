import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en';
import zh from '../i18n/locales/zh';
import ru from '../i18n/locales/ru';
import es from '../i18n/locales/es';
import pt from '../i18n/locales/pt';
import ar from '../i18n/locales/ar';
import he from '../i18n/locales/he';
import pl from '../i18n/locales/pl';
import sr from '../i18n/locales/sr';
import uk from '../i18n/locales/uk';
import type { CatalogProduct } from './catalog';
import { PRODUCT_SEARCH_MAX_LENGTH } from './product-search-limit';
import {
  dictOptionLabel,
  findSeriesByKey,
  groupBySeries,
  homeShowcaseGroups,
  productCategoryLabel,
  productDescription,
  productDisplayName,
  productTitleRepeatsModel,
  productFinishLabels,
  summarizeFinishLabels,
  productImages,
  productMaterialLabels,
  productsFilterPath,
  productSpecs,
  productStyleLabel,
  productVariantSizes,
  seriesDisplayName,
  seriesKeyFromGroup,
  seriesKeyFromProduct,
  seriesLabelFromProduct,
  type DictOption,
} from './catalog';

/**
 * 必填字段的空白默认值：空串 / 空对象 / 空数组，而不是编造内容。
 * 取值函数（`pickTranslated` 的 `?? ''`、`productImages` 的 `Array.isArray`）对"空值"与
 * "字段缺失"的处理一致，所以补默认值不改变断言的含义——但 `CatalogProduct` 现在要求
 * 这些字段一定在（依据是数据库的 NOT NULL 约束），不补就编译不过。
 */
const BLANK_PRODUCT: Omit<CatalogProduct, 'id'> = {
  companyCode: '',
  translations: {},
  installationMethod: '',
  installationMethodName: '',
  material: '',
  materialName: '',
  // `seriesId`/`seriesSlug` 不再是必填（T04：`series_id` 现可空，209 条新导入产品全为 NULL）。
  // 仍给出默认值，供"有结构系列"的用例就地覆盖。
  seriesId: 1,
  seriesSlug: '',
  seriesTranslations: {},
  subtype: null,
  imagePath: null,
  images: [],
  // T03 聚合字段：`category`/`style` 是后端可空 ManyToOne（序列化成 null），
  // 但 openapi-typescript 在 `$ref` 旁丢掉 null，故本地类型只保留"键可能在"（不写 `| null`）；
  // 其余四项恒为数组（无数据时空数组）。
  materials: [],
  finishes: [],
  variants: [],
  productImages: [],
};

/**
 * 只想测某个字段时用它补上其余必填项，避免每个用例都写一遍。
 *
 * ⚠️ 结尾的 `as` 是**有意**的：`CatalogProduct` 从契约派生，类型层面承诺"NOT NULL 的列
 * 一定在、一定是字符串"；但运行时这些值来自 `json.data as CatalogProduct[]` ——
 * 那是**类型断言、不是校验**。下面有用例要守的恰恰是取值函数对 `null` 的兜底
 * （那是取值函数的职责，不是 DTO 的），所以夹具必须能喂进类型不允许的值。
 * 键名仍受检查（字段名拼错会红），只放开值的类型。
 */
const p = (fields: Partial<Record<Exclude<keyof CatalogProduct, 'id'>, unknown>>): CatalogProduct =>
  ({ ...BLANK_PRODUCT, id: 1, ...fields }) as CatalogProduct;

/**
 * 造一份"名称"译文映射：`names({ zh: '旋钮', en: 'Knob' })`
 * → `{ zh: { name: '旋钮' }, en: { name: 'Knob' } }`。
 *
 * 名称/描述已迁到"一行一语言"的 `translations`，用例里到处手写嵌套对象既啰嗦又容易漏键。
 *
 * ⚠️ 每条都带 `reviewStatus: 'reviewed'`：取值口径是**严格白名单**（只有显式 reviewed 可读），
 * 缺了它这些夹具会被当成"未校对"而不可读——那不是在测回退链，而是测错了东西。
 */
const names = (byLang: Record<string, string>): Record<string, { name: string; reviewStatus: string }> =>
  Object.fromEntries(
    Object.entries(byLang).map(([lang, name]) => [lang, { name, reviewStatus: 'reviewed' }])
  );

/**
 * 造一份"名称 + 描述"的产品译文映射（`null` 表示"该语言没有描述"）。
 *
 * 同样补 `reviewStatus: 'reviewed'`（口径见上）。
 */
const named = (
  byLang: Record<string, { name?: string | null; description?: string | null }>
): Record<string, { name?: string | null; description?: string | null; reviewStatus: string }> =>
  Object.fromEntries(
    Object.entries(byLang).map(([lang, entry]) => [lang, { ...entry, reviewStatus: 'reviewed' }])
  );

/**
 * 产品列表/详情页共用的数据层（本轮回归）。
 *
 * 这些用例守的是"改了会静默出错、但肉眼很难发现"的三件事：
 * 1. 取名的双向回退（详情页 <h1> 曾会渲染字面量 undefined）；
 * 2. 图集的空串过滤（<Image src=""> 会渲染成破图）；
 * 3. 参数表的顺序与"缺值不渲染空槽"。
 *
 * 另外用 i18n key 全量对齐守一条真实事故：语言包缺 key 时 i18next 会把 key 本身
 * 当作文案渲染到页面上（例如直接显示 "productDetail.series"）。
 */

const LOCALES: Record<string, typeof en> = { en, zh, ru, es, pt, ar, he, pl, sr, uk };

/** 本轮新增/使用的 key：任一语言缺一个，对应页面就会出现字面量 key。 */
const REQUIRED_PRODUCTS_KEYS = [
  'title',
  'subtitle',
  'metaDescription',
  'heading',
  'allProducts',
  'customize',
  'getQuote',
  'relatedProducts',
  'viewDetails',
  'material',
  'loadError',
  'loadErrorHint',
  'emptyTitle',
  'emptyHint',
  'customizeMessage',
  'defaultDescription',
  'filterSeriesLabel',
  'showing',
  'clearFilters',
  'clearSeries',
  'clearMaterial',
  // T04 新增筛选维度：类目 / 风格系列 / 表面处理 / 尺寸区间（10 种语言都要有）。
  'category',
  'style',
  'finish',
  'clearCategory',
  'clearStyle',
  'clearFinish',
  'clearInstall',
  'clearSize',
  'sizeRangeLabel',
  'sizeMinPlaceholder',
  'sizeMaxPlaceholder',
  'sizeMinLabel',
  'sizeMaxLabel',
  'sizeRangeOrder',
  'sizeApply',
  // 列表页服务端化后新增：搜索 / 排序 / 分页 / 空态（见 lib/products-query.ts 与 ProductsClient）
  'searchLabel',
  'searchPlaceholder',
  'searchSubmit',
  'searchTooLong',
  'clearSearch',
  'sortLabel',
  'sort_newest',
  'sort_code',
  'prevPage',
  'nextPage',
  'pageStatus',
  'paginationLabel',
  'noResultsTitle',
  'noResultsHint',
] as const;

const REQUIRED_PRODUCT_DETAIL_KEYS = [
  'home',
  'customize',
  'customizeMessage',
  'code',
  'installation',
  'subtype',
  'series',
  'customizationAvailable',
  'customizationDescription',
  'downloads',
  'gallery',
  'galleryCount',
  'imageN',
  'prevImage',
  'nextImage',
  'zoomIn',
  'zoomOut',
  'specsTitle',
  'relatedHint',
  'inquireSeries',
  'seriesInquiryMessage',
  // T04：变体（SKU）选择器文案。
  'variantsTitle',
  'variantDefault',
] as const;

describe('i18n 文案完整性（10 种语言）', () => {
  it('products 节点包含页面用到的全部 key', () => {
    for (const [lang, dict] of Object.entries(LOCALES)) {
      const products = dict.products as Record<string, unknown>;
      for (const key of REQUIRED_PRODUCTS_KEYS) {
        expect(products[key], `${lang}.products.${key}`).toBeTypeOf('string');
        expect((products[key] as string).length, `${lang}.products.${key} 为空`).toBeGreaterThan(0);
      }
    }
  });

  it('productDetail 节点包含页面用到的全部 key', () => {
    for (const [lang, dict] of Object.entries(LOCALES)) {
      const detail = dict.productDetail as Record<string, unknown>;
      for (const key of REQUIRED_PRODUCT_DETAIL_KEYS) {
        expect(detail[key], `${lang}.productDetail.${key}`).toBeTypeOf('string');
        expect((detail[key] as string).length, `${lang}.productDetail.${key} 为空`).toBeGreaterThan(0);
      }
    }
  });

  it('带插值的文案保留了占位符，且不含残留的中文（除 zh 外）', () => {
    const interpolated = ['showing'] as const;
    for (const [lang, dict] of Object.entries(LOCALES)) {
      const products = dict.products as Record<string, string>;
      for (const key of interpolated) {
        expect(products[key], `${lang}.products.${key}`).toContain('{{');
      }
      if (lang === 'zh') continue;
      const detail = dict.productDetail as Record<string, string>;
      for (const key of ['galleryCount', 'imageN'] as const) {
        expect(detail[key], `${lang}.productDetail.${key} 含中文字符`).not.toMatch(/[\u4e00-\u9fff]/);
      }
    }
  });

  /**
   * 「咨询此系列」的预填正文（OP-26）。
   *
   * 三件事都会静默坏掉，所以逐条钉住：
   * 1. **两个占位符缺一不可**——`{{series}}` 是访客语言的显示名（销售看人话），
   *    `{{slug}}` 是语言无关的键（销售定位型号）；少一个，正文里就会留下
   *    `{{slug}}` 字面量或只剩一个读不出型号的名字。
   * 2. **`\n` 必须是两个字符的转义**，不能被写成真实换行（新闻页的 `inquireMessage`
   *    踩过同一个坑，正文会挤成一行）。
   * 3. **非中文语言里不得有中文残留**（`inquireSeries` 是按钮文字，会直接显示在页面上）。
   */
  it('「咨询此系列」的文案：占位符齐备、带换行、无中文残留', () => {
    for (const [lang, dict] of Object.entries(LOCALES)) {
      const detail = dict.productDetail as Record<string, string>;
      // 下面第一条断言即钉住它非空：取值缺失时 toContain 会直接失败
      const message = detail.seriesInquiryMessage!;
      expect(message, `${lang}.productDetail.seriesInquiryMessage`).toContain('{{series}}');
      expect(message, `${lang}.productDetail.seriesInquiryMessage`).toContain('{{slug}}');
      expect(message.split('\n').length, `${lang}.productDetail.seriesInquiryMessage 缺换行`).toBeGreaterThan(1);
      const inquireSeries = detail.inquireSeries!;
      expect(inquireSeries.trim().length, `${lang}.productDetail.inquireSeries 为空`).toBeGreaterThan(0);
      if (lang === 'zh') continue;
      expect(inquireSeries, `${lang}.productDetail.inquireSeries 含中文字符`).not.toMatch(/[\u4e00-\u9fff]/);
      expect(message, `${lang}.productDetail.seriesInquiryMessage 含中文字符`).not.toMatch(/[\u4e00-\u9fff]/);
    }
  });
});

/**
 * 案例展示页（/cases）的语言包。
 *
 * 这一组守的是本轮修掉的真实事故：案例页的错误文案此前是**硬编码中文字符串**
 * （`'加载案例失败，请刷新重试'`），其余 9 种语言的访客会看到中文报错。
 * 所以除了 key 齐备，还要断言非中文语言里不出现中文字符。
 */
const REQUIRED_CASES_KEYS = [
  'title',
  'allCases',
  'heroSubtitle',
  'viewDetails',
  'ctaTitle',
  'ctaDescription',
  'contactUs',
  'browseProducts',
  'inquireSimilarProject',
  'inquireMessage',
  'close',
  'subtitle',
  'heading',
  'loading',
  'errorTitle',
  'errorHint',
  'retry',
  'emptyTitle',
  'emptyHint',
  'noCasesInFilter',
  'clearFilter',
  'caseCount',
  'showingCount',
  'filterLabel',
  'viewDetailsLabel',
  'closeDialog',
  'imageN',
  'caseMeta',
] as const;

const REQUIRED_SECTORS = ['office', 'hotel', 'hospital', 'education', 'residential', 'retail'] as const;

describe('i18n 案例页文案（10 种语言）', () => {
  it('cases 节点包含页面用到的全部 key', () => {
    for (const [lang, dict] of Object.entries(LOCALES)) {
      const cases = dict.cases as Record<string, unknown>;
      for (const key of REQUIRED_CASES_KEYS) {
        expect(cases[key], `${lang}.cases.${key}`).toBeTypeOf('string');
        expect((cases[key] as string).length, `${lang}.cases.${key} 为空`).toBeGreaterThan(0);
      }
    }
  });

  it('六个行业标签齐备（与后端 sector 口径一致）', () => {
    for (const [lang, dict] of Object.entries(LOCALES)) {
      const sectors = (dict.cases as { sectors: Record<string, unknown> }).sectors;
      for (const key of REQUIRED_SECTORS) {
        expect(typeof sectors[key], `${lang}.cases.sectors.${key}`).toBe('string');
        expect((sectors[key] as string).length, `${lang}.cases.sectors.${key} 为空`).toBeGreaterThan(0);
      }
    }
  });

  it('非中文语言里没有残留中文（本轮修的硬编码报错就是这一类）', () => {
    const checked = ['errorTitle', 'errorHint', 'retry', 'emptyTitle', 'emptyHint', 'noCasesInFilter', 'clearFilter', 'loading'] as const;
    for (const [lang, dict] of Object.entries(LOCALES)) {
      if (lang === 'zh') continue;
      const cases = dict.cases as unknown as Record<string, string>;
      for (const key of checked) {
        expect(cases[key], `${lang}.cases.${key} 含中文字符`).not.toMatch(/[\u4e00-\u9fff]/);
      }
    }
  });

  it('带插值的文案保留了占位符', () => {
    for (const [lang, dict] of Object.entries(LOCALES)) {
      const cases = dict.cases as unknown as Record<string, string>;
      expect(cases.caseCount, `${lang}.cases.caseCount`).toContain('{{count}}');
      expect(cases.showingCount, `${lang}.cases.showingCount`).toMatch(/\{\{shown\}\}.*\{\{total\}\}/);
      expect(cases.viewDetailsLabel, `${lang}.cases.viewDetailsLabel`).toContain('{{name}}');
      expect(cases.imageN, `${lang}.cases.imageN`).toContain('{{name}}');
      expect(cases.caseMeta, `${lang}.cases.caseMeta`).toMatch(/\{\{index\}\}.*\{\{total\}\}/);
      // 占位符之间隔着换行转义（\n），所以用 [\s\S] 而不是 .（. 不匹配换行）
      expect(cases.inquireMessage, `${lang}.cases.inquireMessage`).toMatch(/\{\{name\}\}[\s\S]*\{\{sector\}\}/);
    }
  });

  /**
   * 预填链路已改为显式 type（lib/contact-prefill.ts），下面这条守的是"别再退回去靠文案嗅探"：
   * 旧实现嗅探 'Customize'，而各语言包的 products.customize 大多不含它 ——
   * 也就是说这条路只在中文下有效。断言这些取值确实"不可嗅探"，即显式 type 是唯一可靠手段。
   */
  it('products.customize 的取值大多不含 "Customize"（说明不能靠嗅探文案判类型）', () => {
    const notSniffable: string[] = [];
    for (const [lang, dict] of Object.entries(LOCALES)) {
      const products = dict.products as unknown as Record<string, string>;
      // 上一行已断言语种值确实是字符串
      const value = products.customize!;
      expect(typeof value, `${lang}.products.customize`).toBe('string');
      if (!value.includes('Customize')) notSniffable.push(lang);
    }
    // 除中文（含"定制"）外，其余语言的取值都不含 'Customize' —— 旧实现在这些语言下全部失效
    expect(notSniffable.length).toBeGreaterThanOrEqual(9);
    expect(notSniffable).toContain('en'); // 连英文都是全大写 CUSTOMIZE，旧嗅探同样不命中
  });
});

/**
 * 新闻动态页（/news）的语言包。
 *
 * 除了 key 齐备，这里守的是本轮修掉的一条**真实事故**：新闻页的错误文案此前是
 * **硬编码中文字符串**（`'加载新闻失败，请刷新重试'`），其余 9 种语言的访客会看到中文报错，
 * 与案例页是同一个坑。
 */
const REQUIRED_NEWS_KEYS = [
  'title',
  'heroSubtitle',
  'all',
  'featured',
  'readMore',
  'readFullArticle',
  'loadMore',
  'noNewsInCategory',
  'viewAllNews',
  'ctaTitle',
  'ctaDescription',
  'contactUs',
  'close',
  'inquire',
  'heading',
  'articleCount',
  'showingCount',
  'filterLabel',
  'loading',
  'errorTitle',
  'errorHint',
  'retry',
  'emptyTitle',
  'emptyHint',
  'viewDetailsLabel',
  'closeDialog',
  'imageN',
  'inquireMessage',
] as const;

const REQUIRED_NEWS_CATEGORIES = ['product', 'exhibition', 'company', 'industry'] as const;

describe('i18n 新闻页文案（10 种语言）', () => {
  it('news 节点包含页面用到的全部 key', () => {
    for (const [lang, dict] of Object.entries(LOCALES)) {
      const news = dict.news as Record<string, unknown>;
      for (const key of REQUIRED_NEWS_KEYS) {
        expect(news[key], `${lang}.news.${key}`).toBeTypeOf('string');
        expect((news[key] as string).length, `${lang}.news.${key} 为空`).toBeGreaterThan(0);
      }
    }
  });

  it('四个分类标签齐备', () => {
    for (const [lang, dict] of Object.entries(LOCALES)) {
      const categories = (dict.news as { categories: Record<string, unknown> }).categories;
      for (const key of REQUIRED_NEWS_CATEGORIES) {
        expect(typeof categories[key], `${lang}.news.categories.${key}`).toBe('string');
        expect((categories[key] as string).length, `${lang}.news.categories.${key} 为空`).toBeGreaterThan(0);
      }
    }
  });

  it('非中文语言里没有残留中文（本轮修的硬编码报错就是这一类）', () => {
    for (const [lang, dict] of Object.entries(LOCALES)) {
      if (lang === 'zh') continue;
      const news = dict.news as unknown as Record<string, string>;
      for (const key of REQUIRED_NEWS_KEYS) {
        expect(news[key], `${lang}.news.${key} 含中文字符`).not.toMatch(/[\u4e00-\u9fff]/);
      }
    }
  });

  it('带插值的文案保留了占位符', () => {
    for (const [lang, dict] of Object.entries(LOCALES)) {
      const news = dict.news as unknown as Record<string, string>;
      expect(news.articleCount, `${lang}.news.articleCount`).toContain('{{count}}');
      expect(news.showingCount, `${lang}.news.showingCount`).toMatch(/\{\{shown\}\}[\s\S]*\{\{total\}\}/);
      expect(news.viewDetailsLabel, `${lang}.news.viewDetailsLabel`).toContain('{{name}}');
      expect(news.imageN, `${lang}.news.imageN`).toContain('{{name}}');
      expect(news.inquireMessage, `${lang}.news.inquireMessage`).toContain('{{name}}');
    }
  });

  it('咨询预填正文里带换行（\\n 必须是两字符转义，不能被写成真实换行）', () => {
    for (const [lang, dict] of Object.entries(LOCALES)) {
      const news = dict.news as unknown as Record<string, string>;
      // 上一行断言它含换行，取值缺失时该断言会直接失败
      const inquireMessage = news.inquireMessage!;
      expect(inquireMessage, `${lang}.news.inquireMessage`).toContain('\n');
      expect(inquireMessage.split('\n').length, `${lang}.news.inquireMessage`).toBeGreaterThan(1);
    }
  });
});

/**
 * 死 key 回归锁。
 *
 * 这些 key 属于 Sanity 时代写死的静态内容（项目早已改为后端 CMS，见
 * `docs/handbook/优化点.md` §11 归档说明里"移除 `app/products/data.ts`"那次）：
 * - `news` 下有 4 个 demo 字段（`date1`/`date2`/`news1`/`news2`）与 8 篇带长正文的静态新闻，
 *   **10 个语言包合计占了近四成源码体积**，而全仓代码引用数为 0；
 * - `cases` 下有 5 个同样无人引用的 key。
 * 删掉之后加这条断言，防止旧分支合并时把它们带回来。
 */
const REMOVED_NEWS_KEYS = [
  'date1',
  'date2',
  'news1',
  'news2',
  'new-product-line-2026',
  'canton-fair-2026',
  'factory-expansion',
  'smart-hardware-trend',
  'sustainability-initiative',
  'european-market-entry',
  'hotel-partnership',
  'design-award-2025',
  // 日期标签改为 <time> 的机器可读值 + 本地化格式，不再靠拼接一个"尾部带不可见空格"的短句
  'publishedOn',
  // hero 图是装饰图（标题已在正文里），alt 留空
  'heroAlt',
] as const;

const REMOVED_CASES_KEYS = ['client', 'heroAlt', 'noCasesInCategory', 'viewAllCases', 'projectInquiry'] as const;

describe('i18n 死 key（体积回归锁）', () => {
  it('从未被引用的静态新闻与死 key 不得复活', () => {
    for (const [lang, dict] of Object.entries(LOCALES)) {
      const news = dict.news as Record<string, unknown>;
      for (const key of REMOVED_NEWS_KEYS) {
        expect(news[key], `${lang}.news.${key} 应已删除`).toBeUndefined();
      }
      const cases = dict.cases as Record<string, unknown>;
      for (const key of REMOVED_CASES_KEYS) {
        expect(cases[key], `${lang}.cases.${key} 应已删除`).toBeUndefined();
      }
    }
  });
});

/**
 * 语言包**全量键位对齐**守卫（OP-94 的同型防线）。
 *
 * 为什么必须有它：上面那些 `REQUIRED_*_KEYS` / `REMOVED_*_KEYS` 都是**白名单式**——只能守住
 * "有人手动列进去的键"。将来任何人在 `en.ts` 加一个键、忘了同步 `uk.ts`，只要没人把它加进
 * 白名单，守卫**照样绿**；而语言包缺键时 i18next 会把 key 本身当文案渲染到页面上
 * （OP-94：访客看到字面量 `products.sortLabel`），不报错、不抛异常。
 *
 * 这条守卫反过来做：把每个语言包递归展开成**叶子键路径集合**（形如 `products.pageStatus`），
 * 以 `en` 为基准，要求每个语言 `missing = 0` **且** `extra = 0`——两个方向都查。只查 missing
 * 会漏掉"某语言多出别人没有的键"（同样是漂移：那条文案在别的语言里没有对应，切语言时行为不一致）。
 *
 * 只对齐**键路径**，不对齐**值**：各语言文案本就不同，值不参与比较。
 * 数组整体视为叶子（语言包里的数组是数据形状，不是翻译键——逐项对齐数组会误报）。
 */
function leafKeyPaths(node: unknown, prefix = ''): string[] {
  if (node === null || typeof node !== 'object' || Array.isArray(node)) {
    return prefix === '' ? [] : [prefix];
  }
  const out: string[] = [];
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    const path = prefix === '' ? key : `${prefix}.${key}`;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      out.push(...leafKeyPaths(value, path));
    } else {
      out.push(path);
    }
  }
  return out;
}

describe('i18n 键位全量对齐（10 种语言，以 en 为基准）', () => {
  const enLeafKeys = leafKeyPaths(en);

  /**
   * 防空转：展开函数若写错（把整个 dict 当成叶子、或直接返回 []），下面"missing/extra 全空"
   * 会**假绿**。用 en 的叶子键数兜底——阈值 400 远低于当前实际值，只在展开彻底失效时才触发。
   */
  it('防空转：en 能展开出 > 400 个叶子键路径', () => {
    expect(
      enLeafKeys.length,
      `en 只展开出 ${enLeafKeys.length} 个叶子键，展开函数疑似失效`,
    ).toBeGreaterThan(400);
  });

  it('每种语言的叶子键路径与 en 完全一致（missing=0 且 extra=0）', () => {
    const enSet = new Set(enLeafKeys);
    for (const [lang, dict] of Object.entries(LOCALES)) {
      const langSet = new Set(leafKeyPaths(dict));
      const missing = enLeafKeys.filter((key) => !langSet.has(key));
      const extra = [...langSet].filter((key) => !enSet.has(key));
      expect(
        missing,
        `${lang} 缺少键（对照 en；缺一个就会渲染出字面量 key）：${missing.join(', ')}`,
      ).toEqual([]);
      expect(
        extra,
        `${lang} 多出 en 没有的键（同为漂移，切换语言时行为不一致）：${extra.join(', ')}`,
      ).toEqual([]);
    }
  });
});

/**
 * meta description 的长度上限（SERP 截断线）。
 *
 * 守的是一条**测试全绿也照样漏过**的缺陷：本文件此前对语言包只校验**键存在**（`REQUIRED_*_KEYS`）
 * 与**键位对齐**，值的**长度**没有任何约束。于是 2026-09-22 改稿 `/products` 与 `/contact` 的
 * metaDescription 时，7 个语种悄悄越过了 160 字符（uk contact 190、pl contact 183、ru contact 179、
 * pt products 176、es contact 175、es products 166、pt contact 165），只有人肉量才看得见——
 * 搜索引擎会在截断线处掐掉后半句。
 *
 * 上限取 **160**：Google 桌面端 SERP 大约 155–160 字符开始截断（按像素宽度算，各语言略有差异，
 * 160 是通用经验值）。这是**项目口径**，要调就改这一个常量。
 */
const META_DESCRIPTION_MAX = 160;

/**
 * 需要精确查长度的两条。`products` 那条是**双重用途**——既进 `app/products/page.tsx` 的 metadata，
 * 又被 `app/products/ProductsClient.tsx` 当深色 hero 的**可见副标题**渲染，
 * 所以压长度时不能压成关键词堆砌。
 */
const metaDescriptions = (dict: typeof en): Array<[string, string]> => [
  ['products', dict.products.metaDescription],
  ['contact', dict.contact.metaDescription],
];

/**
 * `seriesPage.metaDescription` 带 `{{series}}` 占位符，**渲染后的长度取决于系列名（来自数据库）**，
 * 静态查不到。所以只能查模板 + 给系列名留余量：实测最长的系列名是 `1-Bar Handle Series`（19 字符），
 * 留 20 是余量。这是**上界**而不是精确值——要精确得等运行时。
 */
const SERIES_NAME_RESERVE = 20;

describe('meta description 长度（SERP 截断线 160 字符）', () => {
  it('防空转：10 个语言包的 products / contact 两条都取到了非空文案', () => {
    // 没有这条，"长度全部达标"可能只是因为取值失败（键改名 / 取到 undefined 后 length 报错被吞）
    const checked: string[] = [];
    for (const [lang, dict] of Object.entries(LOCALES)) {
      for (const [label, value] of metaDescriptions(dict)) {
        expect(typeof value, `${lang}.${label}.metaDescription 取不到字符串`).toBe('string');
        expect(value.length, `${lang}.${label}.metaDescription 短得不像元描述`).toBeGreaterThan(40);
        checked.push(`${lang}.${label}`);
      }
    }
    expect(checked).toHaveLength(Object.keys(LOCALES).length * 2);
  });

  it('每条都不超过 160 字符（超出会被 SERP 截断）', () => {
    const over: string[] = [];
    for (const [lang, dict] of Object.entries(LOCALES)) {
      for (const [label, value] of metaDescriptions(dict)) {
        if (value.length > META_DESCRIPTION_MAX) over.push(`${lang}.${label}.metaDescription = ${value.length}`);
      }
    }
    expect(
      over,
      `以下元描述超过 ${META_DESCRIPTION_MAX} 字符，SERP 会截断后半句：\n${over.join('\n')}\n` +
        `注意 products 那条还被 /products 的 hero 当可见副标题渲染，压长度时别压成关键词堆砌。`,
    ).toEqual([]);
  });

  it('seriesPage 模板 + 系列名余量也不超过 160（模板查得到，渲染长度查不到）', () => {
    const over: string[] = [];
    for (const [lang, dict] of Object.entries(LOCALES)) {
      const template = dict.seriesPage.metaDescription;
      expect(template, `${lang}.seriesPage.metaDescription 丢了 {{series}} 占位符`).toContain('{{series}}');
      // 占位符会被替换成系列名：先扣掉它的字面长度，再加上预留
      const rendered = template.length - '{{series}}'.length + SERIES_NAME_RESERVE;
      if (rendered > META_DESCRIPTION_MAX) over.push(`${lang} = ${rendered}（模板 ${template.length}）`);
    }
    expect(
      over,
      `以下 seriesPage 元描述预留系列名后超过 ${META_DESCRIPTION_MAX} 字符：\n${over.join('\n')}`,
    ).toEqual([]);
  });
});

/**
 * 系列名与系列键（本轮新增：`series.name_en` + `series.slug`）。
 *
 * 守的是这条真实缺陷：系列名此前只有中文，英文站的首页磁贴与筛选条直接露出中文，
 * 链接甚至是 `/products?series=1条形`（中文进了 URL）。加了 slug + 英文名之后，
 * 关键是**回退链不能断**：旧数据没有 slug/nameEn 时行为必须与今天完全一致
 * （按中文名匹配、显示中文名），否则老链接会变成空列表。
 */
describe('seriesKeyFromProduct / seriesLabelFromProduct（回退链）', () => {
  it('有 slug 用 slug（各语言同一个 URL 键）', () => {
    expect(seriesKeyFromProduct({ seriesSlug: 'knob', seriesTranslations: names({ zh: '旋钮' }) })).toBe('knob');
  });

  it('没有 slug 时回退中文系列名（兼容 ?series=1条形 这类旧链接）', () => {
    // V9 起 slug 是 NOT NULL 唯一键；这里用"存在但为空"覆盖旧数据/兜底分支。
    expect(seriesKeyFromProduct({ seriesSlug: '', seriesTranslations: names({ zh: '1条形' }) })).toBe('1条形');
    expect(seriesKeyFromProduct({ seriesSlug: '   ', seriesTranslations: names({ zh: '1条形' }) })).toBe('1条形');
  });

  it('两边都没有时返回空串（调用方跳过，不产生空键）', () => {
    expect(seriesKeyFromProduct({ seriesSlug: '', seriesTranslations: {} })).toBe('');
  });

  it('中文侧显示中文名，其余语言优先英文名', () => {
    const product = { seriesTranslations: names({ zh: '旋钮', en: 'Knob Handle Series' }) };
    expect(seriesLabelFromProduct(product, 'zh')).toBe('旋钮');
    expect(seriesLabelFromProduct(product, 'zh-CN')).toBe('旋钮');
    expect(seriesLabelFromProduct(product, 'en')).toBe('Knob Handle Series');
    expect(seriesLabelFromProduct(product, 'ru')).toBe('Knob Handle Series');
  });

  it('英文名缺失时非中文语言回退中文名（宁可显示中文，也不能空白）', () => {
    expect(seriesLabelFromProduct({ seriesTranslations: names({ zh: '旋钮' }) }, 'en')).toBe('旋钮');
    expect(
      seriesLabelFromProduct(
        {
          seriesTranslations: {
            zh: { name: '旋钮', reviewStatus: 'reviewed' },
            en: { name: '  ', reviewStatus: 'reviewed' },
          },
        },
        'en'
      )
    ).toBe('旋钮');
  });

  it('中文名缺失时中文侧回退英文名；两侧都空返回空串', () => {
    expect(seriesLabelFromProduct({ seriesTranslations: names({ en: 'Knob' }) }, 'zh')).toBe('Knob');
    expect(seriesLabelFromProduct({ seriesTranslations: {} }, 'en')).toBe('');
  });

  it('draft 译文视同不存在，回退到下一个语言（设计 §1.2 的两层过滤）', () => {
    expect(
      seriesLabelFromProduct(
        {
          seriesTranslations: {
            zh: { name: '旋钮', reviewStatus: 'draft' },
            en: { name: 'Knob', reviewStatus: 'reviewed' },
          },
        },
        'zh'
      )
    ).toBe('Knob');
  });
});

describe('groupBySeries（按 slug 聚合，语言切换不改变分组数）', () => {
  /** 同 `p`，但允许指定 `id`（聚合用例需要不同 id 才能验证"聚成一组"）。 */
  const cp = (fields: Partial<CatalogProduct> & { id: number }): CatalogProduct =>
    ({ ...BLANK_PRODUCT, ...fields }) as CatalogProduct;

  it('同一个系列的两条产品聚成一组，并带上 slug 与译文', () => {
    const seriesTranslations = names({ zh: '旋钮', en: 'Knob Handle Series' });
    const groups = groupBySeries([
      cp({ id: 1, seriesSlug: 'knob', seriesTranslations }),
      cp({ id: 2, seriesSlug: 'knob', seriesTranslations }),
    ]);
    expect(groups).toHaveLength(1);
    // 上一行已钉住只有一组
    expect(groups[0]!).toMatchObject({ slug: 'knob', count: 2 });
    expect(seriesDisplayName(groups[0]!, 'zh')).toBe('旋钮');
    expect(seriesDisplayName(groups[0]!, 'en')).toBe('Knob Handle Series');
  });

  it('没有 slug 的旧数据仍按中文系列名聚合', () => {
    const groups = groupBySeries([
      cp({ id: 1, seriesSlug: '', seriesTranslations: names({ zh: '隐藏式' }) }),
      cp({ id: 2, seriesSlug: '', seriesTranslations: names({ zh: '隐藏式' }) }),
      cp({ id: 3, seriesSlug: '', seriesTranslations: names({ zh: '嵌入式' }) }),
    ]);
    expect(groups.map((g) => seriesDisplayName(g, 'zh')).sort()).toEqual(['嵌入式', '隐藏式']);
    expect(groups.find((g) => seriesDisplayName(g, 'zh') === '隐藏式')?.count).toBe(2);
    expect(groups.find((g) => seriesDisplayName(g, 'zh') === '隐藏式')?.slug).toBe('');
  });

  it('系列键与译文都缺失的产品不参与聚合', () => {
    expect(
      groupBySeries([cp({ id: 1, seriesSlug: '', seriesTranslations: {} }), cp({ id: 2 })])
    ).toEqual([]);
  });

  it('代表图取首个有图产品的第一张图', () => {
    const groups = groupBySeries([
      cp({ id: 1, seriesSlug: 'knob', imagePath: '/a.png' }),
      cp({ id: 2, seriesSlug: 'knob', images: ['/b.png'] }),
    ]);
    expect(groups[0]!.image).toBe('/a.png');
  });

  it('仅有 productImages 时仍有代表图，且结构化图优先于旧列', () => {
    const onlyStructured = groupBySeries([
      cp({
        id: 1,
        seriesSlug: 'knob',
        imagePath: null,
        images: [],
        productImages: [
          { imagePath: '', isCover: true },
          { imagePath: '/struct/cover.png', isCover: false },
        ],
      }),
    ]);
    expect(onlyStructured[0]!.image).toBe('/struct/cover.png');

    const preferStructured = groupBySeries([
      cp({
        id: 1,
        seriesSlug: 'knob',
        images: ['/legacy/x.png'],
        imagePath: '/legacy/cover.png',
        productImages: [{ imagePath: '/struct/cover.png', isCover: true }],
      }),
    ]);
    expect(preferStructured[0]!.image).toBe('/struct/cover.png');
  });
});

/**
 * 首页磁贴的聚合选择。
 *
 * 2026 导入（V16）把 209 条产品的 `series_id` 一律置 NULL：源表没有结构系列，
 * 序列化后没有 slug、也没有系列名。`groupBySeries` 会跳过它们，磁贴退回静态图。
 * 导入实际写上的维度是类目（`product_categories`，对应表 A 列）。多数产品没有
 * 结构系列时按类目聚合；多数仍有系列时维持按系列（旧库不回退成空）。
 */
describe('homeShowcaseGroups（空 series 时按导入类目，封面走 productImages）', () => {
  const cp = (fields: Partial<CatalogProduct> & { id: number }): CatalogProduct =>
    ({ ...BLANK_PRODUCT, ...fields }) as CatalogProduct;

  const category = (code: string, sortOrder: number, zhName: string) => ({
    id: sortOrder,
    code,
    sortOrder,
    version: 0,
    translations: names({ zh: zhName, en: zhName }),
  });

  it('多数产品没有结构系列时按类目 sortOrder 聚合，链接进 ?category=，封面只用 productImages', () => {
    const groups = homeShowcaseGroups([
      cp({
        id: 1,
        seriesSlug: '',
        seriesTranslations: {},
        category: category('FUNCTIONAL', 2, '功能五金'),
        images: ['/legacy/should-not-win.png'],
        imagePath: '/legacy/cover.png',
        productImages: [{ imagePath: '/struct/functional.png', isCover: true }],
      }),
      cp({
        id: 2,
        seriesSlug: '',
        seriesTranslations: {},
        category: category('HANDLE', 1, '拉手'),
        images: [],
        imagePath: null,
        productImages: [{ imagePath: '/struct/handle.png', isCover: true }],
      }),
      cp({
        id: 3,
        seriesSlug: 'knob',
        seriesTranslations: names({ zh: '旋钮' }),
        category: category('HANDLE', 1, '拉手'),
        images: ['/legacy/handle.png'],
        imagePath: '/legacy/handle-cover.png',
        productImages: [],
      }),
    ]);

    expect(groups.map((group) => group.key)).toEqual(['HANDLE', 'FUNCTIONAL']);
    expect(groups[0]).toMatchObject({
      kind: 'category',
      href: '/products?category=HANDLE',
      count: 2,
      image: '/struct/handle.png',
    });
    expect(seriesDisplayName(groups[0]!, 'zh')).toBe('拉手');
    expect(groups[1]).toMatchObject({
      kind: 'category',
      href: '/products?category=FUNCTIONAL',
      count: 1,
      image: '/struct/functional.png',
    });
  });

  it('多数产品仍有结构系列时按系列聚合，仅有 productImages 时仍有代表图', () => {
    const groups = homeShowcaseGroups([
      cp({
        id: 1,
        seriesSlug: 'knob',
        seriesTranslations: names({ zh: '旋钮' }),
        imagePath: null,
        images: [],
        productImages: [{ imagePath: '/struct/knob.png', isCover: true }],
      }),
      cp({
        id: 2,
        seriesSlug: 'concealed',
        seriesTranslations: names({ zh: '隐藏式' }),
        images: ['/legacy/concealed.png'],
        imagePath: null,
        productImages: [],
      }),
    ]);

    expect(groups.map((group) => group.kind)).toEqual(['series', 'series']);
    expect(groups[0]).toMatchObject({
      key: 'knob',
      href: '/series/knob',
      count: 1,
      image: '/struct/knob.png',
    });
    expect(groups[1]).toMatchObject({
      key: 'concealed',
      href: '/series/concealed',
      image: '/legacy/concealed.png',
    });
  });

  it('没有类目也没有系列时返回空数组，调用方走静态磁贴', () => {
    expect(
      homeShowcaseGroups([
        cp({ id: 1, seriesSlug: '', seriesTranslations: {} }),
        cp({ id: 2, seriesSlug: '', seriesTranslations: {} }),
      ])
    ).toEqual([]);
  });
});

describe('seriesDisplayName / seriesKeyFromGroup（磁贴口径）', () => {
  it('磁贴链接键优先 slug，缺失回退中文名', () => {
    expect(seriesKeyFromGroup({ slug: 'knob', translations: names({ zh: '旋钮' }) })).toBe('knob');
    expect(seriesKeyFromGroup({ translations: names({ zh: '旋钮' }) })).toBe('旋钮');
    expect(seriesKeyFromGroup({ slug: '  ', translations: names({ zh: '旋钮' }) })).toBe('旋钮');
  });

  it('磁贴显示名按语言取，回退与产品一致', () => {
    const group = { translations: names({ zh: '旋钮', en: 'Knob Handle Series' }) };
    expect(seriesDisplayName(group, 'zh')).toBe('旋钮');
    expect(seriesDisplayName(group, 'es')).toBe('Knob Handle Series');
    expect(seriesDisplayName({ translations: names({ zh: '旋钮' }) }, 'es')).toBe('旋钮');
  });
});

/**
 * 产品页的两组文案 / 死 key（列表页服务端化后）。
 * - `products.truncated`：曾用于提示"size=500 静默截断"。列表页改为服务端分页后，
 *   拉取不再被截断，这条提示连同它的成因一起删除 —— 断言它不得复活。
 * - 顶层 `categories` 节点：Footer 改用真实系列后已无人引用，删除后不得复活。
 */
describe('i18n 产品页（已删的截断提示与 categories）', () => {
  it('products.truncated 已删除（服务端分页后不再有 size=500 静默截断）', () => {
    for (const [lang, dict] of Object.entries(LOCALES)) {
      const products = dict.products as Record<string, unknown>;
      expect(products.truncated, `${lang}.products.truncated 应已删除`).toBeUndefined();
    }
  });

  it('顶层 categories 节点已删除（Footer 不再用假筛选链接）', () => {
    for (const [lang, dict] of Object.entries(LOCALES)) {
      expect((dict as Record<string, unknown>).categories, `${lang}.categories 应已删除`).toBeUndefined();
    }
  });
});

/**
 * 列表页新增的分页/排序/空态文案（Task C/D）。
 *
 * 守的是"缺 key 会静默露出字面量"这条老事故在 10 种语言下都要成立，外加两条容易写错的：
 * - `pageStatus` 的两个占位符缺一不可（少了 `{{page}}` 就只有总数、少了 `{{total}}` 就分不清页数）；
 * - 非中文语言不得残留中文（前几轮多次踩过硬编码中文的坑）。
 */
describe('i18n 列表页分页/排序/空态文案（10 种语言）', () => {
  const PAGINATION_KEYS = [
    'searchLabel',
    'searchPlaceholder',
    'searchSubmit',
    'searchTooLong',
    'clearSearch',
    'sortLabel',
    'sort_newest',
    'sort_code',
    'prevPage',
    'nextPage',
    'pageStatus',
    'paginationLabel',
    'noResultsTitle',
    'noResultsHint',
  ] as const;

  it('pageStatus 保留 {{page}} 与 {{total}} 两个占位符', () => {
    for (const [lang, dict] of Object.entries(LOCALES)) {
      const products = dict.products as unknown as Record<string, string>;
      expect(products.pageStatus, `${lang}.products.pageStatus`).toContain('{{page}}');
      expect(products.pageStatus, `${lang}.products.pageStatus`).toContain('{{total}}');
    }
  });

  it('非中文语言里没有残留中文（本轮新增文案不得硬编码中文）', () => {
    for (const [lang, dict] of Object.entries(LOCALES)) {
      if (lang === 'zh') continue;
      const products = dict.products as unknown as Record<string, string>;
      for (const key of PAGINATION_KEYS) {
        expect(products[key], `${lang}.products.${key} 含中文字符`).not.toMatch(/[\u4e00-\u9fff]/);
      }
    }
  });
});

describe('productDisplayName（取名回退链）', () => {
  it('按语言取对应字段', () => {
    const product = p({ translations: names({ zh: '铰链', en: 'Hinge' }), companyCode: 'H-1' });
    expect(productDisplayName(product, 'zh')).toBe('铰链');
    expect(productDisplayName(product, 'en')).toBe('Hinge');
    // 旧口径是"两列"（非中文语言只会取 en）；新口径是"请求语言 → en → zh"。
    // 这里没有 ru 行 → 仍回退 en，**结果相同但原因不同**：不是"只认两列"，
    // 而是回退链落到了 en。下面一条用例证明"有 ru 行时会显示 ru"。
    expect(productDisplayName(product, 'ru')).toBe('Hinge');
  });

  it('有请求语言的译文行 → 显示该语言（旧的两列口径做不到）', () => {
    const product = p({ translations: names({ zh: '铰链', en: 'Hinge', ru: 'Петля' }) });
    expect(productDisplayName(product, 'ru')).toBe('Петля');
    // 没有该语言时仍回退 en。
    expect(productDisplayName(product, 'es')).toBe('Hinge');
  });

  it('中文名缺失时英文侧回退（旧实现会渲染 undefined）', () => {
    expect(productDisplayName(p({ translations: names({ en: 'Hinge' }) }), 'zh')).toBe('Hinge');
    expect(
      productDisplayName(
        p({
          translations: {
            zh: { name: '', reviewStatus: 'reviewed' },
            en: { name: 'Hinge', reviewStatus: 'reviewed' },
          },
        }),
        'zh'
      )
    ).toBe('Hinge');
  });

  it('英文名缺失时中文侧回退', () => {
    expect(productDisplayName(p({ translations: names({ zh: '铰链' }) }), 'en')).toBe('铰链');
    expect(
      productDisplayName(
        p({
          translations: {
            zh: { name: '铰链', reviewStatus: 'reviewed' },
            en: { name: '  ', reviewStatus: 'reviewed' },
          },
        }),
        'en'
      )
    ).toBe('铰链');
  });

  it('没有任何译文时回退到公司编码，绝不为空', () => {
    expect(productDisplayName(p({ translations: {}, companyCode: 'C-9' }), 'en')).toBe('C-9');
  });

  it('全空时返回空串而不是 undefined/null（渲染层不出现字面量）', () => {
    const result = productDisplayName(p({}), 'en');
    expect(result).toBe('');
    expect(result).not.toBe('undefined');
  });

  it('去掉首尾空白，避免"只有空格"的名字被当成有值', () => {
    expect(
      productDisplayName(
        p({
          translations: {
            zh: { name: '  铰链  ', reviewStatus: 'reviewed' },
            en: { name: 'Hinge', reviewStatus: 'reviewed' },
          },
        }),
        'zh'
      )
    ).toBe('铰链');
    expect(
      productDisplayName(
        p({
          translations: {
            zh: { name: '   ', reviewStatus: 'reviewed' },
            en: { name: 'Hinge', reviewStatus: 'reviewed' },
          },
        }),
        'zh'
      )
    ).toBe('Hinge');
  });

  it('draft 名称视同不存在（公开页不该显示未校对内容）', () => {
    const product = p({
      translations: {
        zh: { name: '铰链', reviewStatus: 'draft' },
        en: { name: 'Hinge', reviewStatus: 'reviewed' },
      },
    });
    expect(productDisplayName(product, 'zh')).toBe('Hinge');
  });
});

describe('productTitleRepeatsModel（品名与型号相同则不写两遍）', () => {
  it('忽略首尾空白和大小写', () => {
    expect(productTitleRepeatsModel('TABLE', 'TABLE')).toBe(true);
    expect(productTitleRepeatsModel(' table ', 'TABLE')).toBe(true);
    expect(productTitleRepeatsModel('Kv-100', 'KV-100')).toBe(true);
  });

  it('品名只是弱译名、与型号不同，不算重复', () => {
    expect(productTitleRepeatsModel('桌', 'TABLE')).toBe(false);
    expect(productTitleRepeatsModel('阻尼铰链', 'KV')).toBe(false);
    expect(productTitleRepeatsModel('', 'KV')).toBe(false);
    expect(productTitleRepeatsModel('KV', '')).toBe(false);
  });
});

/**
 * 产品正文描述（B11）。
 *
 * 与 `productDisplayName` 的关键差别：**没有值返回空串，不回退到 companyCode**。
 * 空描述是合法状态（旧数据没有、运营也可清空），调用方靠空串决定"要不要渲染描述段落 /
 * 要不要走 SEO 的旧拼接回退"；一旦这里编个编码兜底，详情页就会渲染出只有型号的假描述。
 */
describe('productDescription（描述取值：回退链 + 空值返回空串）', () => {
  it('按语言取对应字段', () => {
    const product = p({
      companyCode: 'H-1',
      translations: named({
        zh: { name: '铰链', description: '不锈钢阻尼铰链，适合橱柜门。' },
        en: { name: 'Hinge', description: 'Stainless steel soft-close hinge for cabinet doors.' },
      }),
    });
    expect(productDescription(product, 'zh')).toBe('不锈钢阻尼铰链，适合橱柜门。');
    expect(productDescription(product, 'en')).toBe('Stainless steel soft-close hinge for cabinet doors.');
    // 没有 ru 行 → 回退 en（与旧两列口径结果相同，原因见 productDisplayName 的用例）。
    expect(productDescription(product, 'ru')).toBe('Stainless steel soft-close hinge for cabinet doors.');
  });

  it('有请求语言的描述 → 显示该语言', () => {
    const product = p({
      translations: named({
        zh: { description: '中文' },
        en: { description: 'English' },
        ru: { description: 'Русский' },
      }),
    });
    expect(productDescription(product, 'ru')).toBe('Русский');
  });

  it('中文描述缺失时非中文侧不受影响；中文侧回退英文描述', () => {
    const product = p({
      translations: named({ zh: { description: null }, en: { description: 'English only description' } }),
    });
    expect(productDescription(product, 'en')).toBe('English only description');
    expect(productDescription(product, 'zh')).toBe('English only description');
  });

  it('英文描述缺失时英文侧回退中文描述', () => {
    const product = p({
      translations: named({ zh: { description: '只有中文描述' }, en: { description: null } }),
    });
    expect(productDescription(product, 'en')).toBe('只有中文描述');
    expect(productDescription(product, 'zh')).toBe('只有中文描述');
  });

  it('两侧都空 → 返回空串（不回退到 companyCode，反证"空描述是合法状态"）', () => {
    const product = p({
      companyCode: 'C-9',
      translations: named({ zh: { description: null }, en: { description: null } }),
    });
    const result = productDescription(product, 'en');
    expect(result).toBe('');
    // 反证：绝不能像 productDisplayName 那样回退到编码。
    expect(result).not.toBe('C-9');
  });

  it('只有空白字符的描述视为空（去掉首尾空白后为空则返回空串）', () => {
    expect(
      productDescription(p({ translations: named({ zh: { description: '   ' }, en: { description: '' } }) }), 'zh')
    ).toBe('');
    expect(
      productDescription(p({ translations: named({ zh: { description: '\n\t' }, en: { description: '  ' } }) }), 'en')
    ).toBe('');
  });

  it('去掉首尾空白，避免"前后带空格的描述"把空白渲染进正文', () => {
    expect(
      productDescription(p({ translations: named({ zh: { description: '  描述  ' }, en: { description: null } }) }), 'zh')
    ).toBe('描述');
  });

  it('全空时返回空串而不是 undefined/null（渲染层不出现字面量）', () => {
    const result = productDescription(p({}), 'en');
    expect(result).toBe('');
    expect(result).not.toBe('undefined');
  });
});

describe('productImages（图集取值与清洗）', () => {
  it('优先用结构化 productImages（product_images 表，T03 起）', () => {
    const result = productImages(
      p({
        productImages: [
          { imagePath: '/struct/a.png', isCover: true },
          { imagePath: '/struct/b.png', isCover: false },
        ],
        images: ['/legacy/x.png'],
        imagePath: '/legacy/cover.png',
      })
    );
    expect(result).toEqual(['/struct/a.png', '/struct/b.png']);
  });

  it('结构化图为空时回退遗留 images，再回退封面', () => {
    expect(productImages(p({ productImages: [], images: ['/legacy/x.png'], imagePath: '/legacy/cover.png' }))).toEqual([
      '/legacy/x.png',
    ]);
    expect(productImages(p({ productImages: [], images: [], imagePath: '/legacy/cover.png' }))).toEqual([
      '/legacy/cover.png',
    ]);
  });

  it('结构化图里的空串被过滤（<Image src=""> 会渲染成破图）', () => {
    expect(
      productImages(
        p({
          productImages: [
            { imagePath: '', isCover: true },
            { imagePath: '/struct/a.png', isCover: false },
          ],
          images: [],
        })
      )
    ).toEqual(['/struct/a.png']);
  });

  it('多图优先', () => {
    expect(productImages(p({ images: ['a.png', 'b.png'], imagePath: 'cover.png' }))).toEqual(['a.png', 'b.png']);
  });

  it('多图为空数组时回退封面', () => {
    expect(productImages(p({ images: [], imagePath: 'cover.png' }))).toEqual(['cover.png']);
  });

  it('多图字段缺失时回退封面', () => {
    expect(productImages(p({ imagePath: 'cover.png' }))).toEqual(['cover.png']);
  });

  it('过滤空串与空白项（<Image src=""> 会渲染成破图）', () => {
    expect(productImages(p({ images: ['', '  ', 'a.png'], imagePath: 'cover.png' }))).toEqual(['a.png']);
    expect(productImages(p({ images: ['', '  '], imagePath: 'cover.png' }))).toEqual(['cover.png']);
    expect(productImages(p({ images: [''], imagePath: '  ' }))).toEqual([]);
  });

  it('完全没有图时返回空数组（调用方渲染占位图标）', () => {
    expect(productImages(p({}))).toEqual([]);
  });
});

describe('productSpecs（参数表顺序与空槽）', () => {
  const fakeT = (key: string) => `label:${key}`;

  it('顺序固定为 类目 → 结构系列 → 风格系列 → 材质 → 表面处理 → 安装方式 → 子类型', () => {
    const specs = productSpecs(
      p({
        category: { id: 1, code: 'HANDLE', translations: names({ zh: '拉手' }) },
        seriesTranslations: names({ zh: '隐藏式' }),
        style: { id: 2, code: 'MODERN', translations: names({ zh: '现代简约' }) },
        materials: [{ code: 'WO', name: '实木', translations: names({ zh: '实木' }) }],
        finishes: [{ code: 'MATTE', name: '哑光', translations: names({ zh: '哑光' }) }],
        installationMethod: 'CLIP',
        installationMethodName: '卡扣安装',
        subtype: 'Gola C型',
      }),
      fakeT,
      'zh'
    );
    expect(specs.map((s) => s.key)).toEqual([
      'category',
      'series',
      'style',
      'material',
      'finish',
      'installation',
      'subtype',
    ]);
    expect(specs.map((s) => s.value)).toEqual([
      '拉手',
      '隐藏式',
      '现代简约',
      '实木',
      '哑光',
      '卡扣安装',
      'Gola C型',
    ]);
  });

  it('缺值的项不产出（不渲染空槽）', () => {
    const specs = productSpecs(p({ seriesTranslations: names({ zh: '隐藏式' }), material: 'WO' }), fakeT, 'zh');
    expect(specs.map((s) => s.key)).toEqual(['series', 'material']);
  });

  it('材质/安装方式优先用字典名，缺失时退回原始代码', () => {
    const specs = productSpecs(p({ material: 'WO', installationMethod: 'CLIP' }), fakeT, 'zh');
    expect(specs.find((s) => s.key === 'material')?.value).toBe('WO');
    expect(specs.find((s) => s.key === 'installation')?.value).toBe('CLIP');
  });

  it('结构化材质优先于遗留扁平列（复合材质用 · 连接）', () => {
    const specs = productSpecs(
      p({
        material: 'LEGACY',
        materialName: '遗留名',
        materials: [
          { code: 'WO', name: '实木', translations: names({ zh: '实木' }) },
          { code: 'MT', name: '金属', translations: names({ zh: '金属' }) },
        ],
      }),
      fakeT,
      'zh'
    );
    expect(specs.find((s) => s.key === 'material')?.value).toBe('实木 · 金属');
  });

  it('只有空白字符的值视为缺失', () => {
    const specs = productSpecs(
      p({ seriesTranslations: { zh: { name: '   ', reviewStatus: 'reviewed' } }, material: '  ', subtype: 'Gola' }),
      fakeT,
      'zh'
    );
    expect(specs.map((s) => s.key)).toEqual(['subtype']);
  });

  it('系列名按传入语言取（本地化，回退链见 lib/translations.ts）', () => {
    const specs = productSpecs(p({ seriesTranslations: names({ zh: '旋钮', en: 'Knob' }) }), fakeT, 'en');
    expect(specs[0]!.value).toBe('Knob');
  });

  it('label 走传入的 t 函数（文案语言由调用方决定）', () => {
    const specs = productSpecs(p({ seriesTranslations: names({ zh: 'x' }) }), fakeT, 'zh');
    expect(specs[0]!.label).toBe('label:productDetail.series');
  });
});

/**
 * 系列落地页的 URL 键匹配（OP-24）。
 *
 * 这套匹配必须与 `seriesKeyFromGroup`（生成链接键）**互为逆运算** —— 否则会出现
 * "首页磁贴点得进去，把同一个 URL 发给客户却 404"这种只在某一条路径上复现的坏法。
 */
describe('findSeriesByKey（系列页 URL 键匹配）', () => {
  const dict = [
    { id: 1, slug: 'one-bar', translations: names({ zh: '1条形', en: '1-Bar Handle Series' }) },
    { id: 2, slug: 'gola-c', translations: names({ zh: 'Gola C型', en: 'Gola C Profile' }) },
    // 旧数据：V2 迁移之前建的系列没有 slug（V9 起 slug 才是 NOT NULL 唯一键）
    { id: 3, slug: '', translations: names({ zh: '隐藏式拉手' }) },
  ];

  it('按 slug 命中', () => {
    expect(findSeriesByKey(dict, 'one-bar')?.id).toBe(1);
    expect(findSeriesByKey(dict, 'gola-c')?.id).toBe(2);
  });

  it('没有 slug 的旧数据按系列名命中（中文名进 URL 也要能打开）', () => {
    expect(findSeriesByKey(dict, '隐藏式拉手')?.id).toBe(3);
  });

  it('前后空白不影响命中（URL 里带进来的是编码后的值）', () => {
    expect(findSeriesByKey(dict, '  one-bar  ')?.id).toBe(1);
  });

  it('找不到 / 空键返回 null，由调用方决定 404', () => {
    expect(findSeriesByKey(dict, 'not-a-series')).toBeNull();
    expect(findSeriesByKey(dict, '')).toBeNull();
    expect(findSeriesByKey(dict, '   ')).toBeNull();
    expect(findSeriesByKey([], 'one-bar')).toBeNull();
  });

  it('不做大小写归一（URL 拼错必须 404，而不是静默命中另一个系列）', () => {
    expect(findSeriesByKey(dict, 'One-Bar')).toBeNull();
  });

  it('与 seriesKeyFromGroup 互为逆运算：字典里每个系列都能用它生成的键找回自己', () => {
    for (const item of dict) {
      const key = seriesKeyFromGroup(item);
      expect(key).not.toBe('');
      expect(findSeriesByKey(dict, key)?.id, `键 ${key} 找不回自己`).toBe(item.id);
    }
  });
});

/**
 * T04 新增的多语言维度取值（类目 / 风格系列 / 材质 / 表面处理 / 变体 / 字典项）。
 *
 * 共同口径：都走 `pickTranslated` 的回退链（请求语言 → en → zh，仅 reviewed 可读），
 * 缺值时返回空串（调用方据此决定"要不要渲染这一项"），绝不渲染字面量 `undefined`。
 */
describe('productCategoryLabel / productStyleLabel（可空 ManyToOne）', () => {
  it('按语言取类目/风格系列名', () => {
    const product = p({
      category: { id: 1, code: 'HANDLE', translations: names({ zh: '拉手', en: 'Handle' }) },
      style: { id: 2, code: 'MODERN', translations: names({ zh: '现代简约', en: 'Modern Minimal' }) },
    });
    expect(productCategoryLabel(product, 'zh')).toBe('拉手');
    expect(productCategoryLabel(product, 'en')).toBe('Handle');
    expect(productStyleLabel(product, 'ru')).toBe('Modern Minimal'); // 无 ru → 回退 en
    expect(productStyleLabel(product, 'zh')).toBe('现代简约');
  });

  it('category/style 不存在时返回空串（不 NPE、不渲染 undefined）', () => {
    const product = p({});
    expect(productCategoryLabel(product, 'en')).toBe('');
    expect(productStyleLabel(product, 'en')).toBe('');
    expect(productCategoryLabel(product, 'en')).not.toBe('undefined');
  });
});

describe('productMaterialLabels / productFinishLabels（多值显示名）', () => {
  it('每条按语言取 translations.name，缺失回退扁平 name 再回退 code', () => {
    const product = p({
      materials: [
        { code: 'WO', name: '实木', translations: names({ zh: '实木', en: 'Solid Wood' }) },
        { code: 'MT', name: '金属', translations: {} }, // 无译文 → 回退扁平 name
        { code: 'GL', name: '', translations: {} }, // 无译文无名字 → 回退 code
      ],
    });
    expect(productMaterialLabels(product, 'zh')).toEqual(['实木', '金属', 'GL']);
    expect(productMaterialLabels(product, 'en')).toEqual(['Solid Wood', '金属', 'GL']);
  });

  it('去重且去空（不渲染重复或空槽）', () => {
    const product = p({
      finishes: [
        { code: 'MATTE', name: '哑光', translations: names({ zh: '哑光' }) },
        { code: 'MATTE', name: '哑光', translations: names({ zh: '哑光' }) },
        { code: '', name: '', translations: {} },
      ],
    });
    expect(productFinishLabels(product, 'zh')).toEqual(['哑光']);
  });

  it('空数组返回空数组（无数据时不产生显示项）', () => {
    expect(productMaterialLabels(p({ materials: [] }), 'zh')).toEqual([]);
    expect(productFinishLabels(p({ finishes: [] }), 'zh')).toEqual([]);
  });
});

describe('summarizeFinishLabels（卡片上的表面处理摘要）', () => {
  it('斜杠墙收成族名，英文短名保持原样', () => {
    expect(
      summarizeFinishLabels([
        '灰色/哑灰/喷粉灰/深灰/浅灰/铁灰/砂灰',
        '黑色/哑黑/砂黑',
      ]),
    ).toBe('灰色 · 黑色');
    expect(summarizeFinishLabels(['Grey', 'Black'])).toBe('Grey · Black');
  });

  it('顿号、全角斜杠和重复族名同样收成一条', () => {
    expect(summarizeFinishLabels(['灰色／哑灰', '灰色、深灰'])).toBe('灰色');
  });

  it('超过上限时省略，不把整表铺开', () => {
    expect(summarizeFinishLabels(['Grey', 'Black', 'Gold', 'Bronze'], 3)).toBe('Grey · Black · Gold…');
  });

  it('空列表是空串', () => {
    expect(summarizeFinishLabels([])).toBe('');
  });
});

describe('productVariantSizes（变体规格原文）', () => {
  it('取每个变体的 sizeText，去重、去空白、保序', () => {
    const product = p({
      variants: [
        { id: 1, sizeText: '300mm' },
        { id: 2, sizeText: ' 300mm ' },
        { id: 3, sizeText: '600mm' },
        { id: 4, sizeText: '   ' },
        { id: 5, sizeText: '' },
      ],
    });
    expect(productVariantSizes(product)).toEqual(['300mm', '600mm']);
  });

  it('无变体返回空数组', () => {
    expect(productVariantSizes(p({ variants: [] }))).toEqual([]);
  });
});

describe('dictOptionLabel（筛选条字典项显示名）', () => {
  const option = (over: Partial<DictOption> = {}): DictOption => ({
    id: 1,
    code: 'STEEL',
    name: '',
    translations: {},
    ...over,
  });

  it('优先按语言取 translations.name', () => {
    expect(dictOptionLabel(option({ translations: names({ zh: '不锈钢', en: 'Stainless Steel' }) }), 'en')).toBe(
      'Stainless Steel'
    );
  });

  it('无译文时回退扁平 name，再回退 code（永不为空）', () => {
    expect(dictOptionLabel(option({ name: '扁平名', translations: {} }), 'en')).toBe('扁平名');
    expect(dictOptionLabel(option({ code: 'CLIP', name: '', translations: {} }), 'en')).toBe('CLIP');
  });
});

/**
 * 产品列表筛选地址（B12/OP-70，T04 扩成 7 维）。
 *
 * 这个函数存在的唯一理由是"口径只能有一处"：页内筛选（`ProductsClient`）、分页、卡片上的
 * 材质链接共用它。写错的代价不是报错，而是**静默失效**——服务端按 URL 取数，参数名/取值对不上
 * 只会安静地显示另一批产品（或全量）。
 *
 * 维度取值分两类（这是 T04 最容易写错的地方）：
 * - 单值维度 `category`/`style`/`series` 用**代码/slug**；
 * - 多值维度 `material`/`finish`/`install` 用**后端代码**（逗号分隔）。
 */
describe('productsFilterPath（筛选地址唯一口径）', () => {
  it('空筛选回到裸路径，不留下 "?" 或空参数', () => {
    expect(productsFilterPath()).toBe('/products');
    expect(productsFilterPath({})).toBe('/products');
    expect(productsFilterPath({ category: null, style: null, series: null })).toBe('/products');
    expect(productsFilterPath({ category: '', style: '', series: '' })).toBe('/products');
    expect(productsFilterPath({ category: '   ', style: '\t', series: '' })).toBe('/products');
    expect(productsFilterPath({ material: [], finish: [], install: [] })).toBe('/products');
    expect(productsFilterPath({ material: '', finish: '  ', install: null })).toBe('/products');
  });

  it('单值维度用代码：category / style / series', () => {
    expect(productsFilterPath({ category: 'HANDLE' })).toBe('/products?category=HANDLE');
    expect(productsFilterPath({ style: 'MODERN_MINIMAL' })).toBe('/products?style=MODERN_MINIMAL');
    expect(productsFilterPath({ series: 'one-bar' })).toBe('/products?series=one-bar');
  });

  it('多值维度用后端代码：material / finish / install（不是显示名）', () => {
    expect(productsFilterPath({ material: 'steel' })).toBe('/products?material=steel');
    expect(productsFilterPath({ finish: 'matte' })).toBe('/products?finish=matte');
    expect(productsFilterPath({ install: 'CLIP' })).toBe('/products?install=CLIP');
    // 参数名写错的话页面照样渲染，只是筛选不生效，所以这条必须钉死。
    expect(productsFilterPath({ material: 'steel' })).not.toContain('category=');
  });

  it('多值参数：数组与逗号串等价，去重、去空白、保序', () => {
    const path = productsFilterPath({ material: ['steel', 'wood'] });
    const qs = new URLSearchParams(path.split('?')[1]);
    expect(qs.get('material')).toBe('steel,wood');
    // 单个逗号串与数组产出同一个 URL（同一状态只产出一个地址）。
    expect(productsFilterPath({ material: 'steel,wood' })).toBe(path);
    expect(productsFilterPath({ material: ['steel', ' steel ', 'wood', ''] })).toBe(path);
  });

  it('尺寸区间：sizeMin / sizeMax 只在有非负数值时出现', () => {
    expect(productsFilterPath({ sizeMin: 100, sizeMax: 500 })).toBe('/products?sizeMin=100&sizeMax=500');
    expect(productsFilterPath({ sizeMin: 100 })).toBe('/products?sizeMin=100');
    expect(productsFilterPath({ sizeMin: null, sizeMax: null })).toBe('/products');
    expect(productsFilterPath({ sizeMin: '' })).toBe('/products');
    expect(productsFilterPath({ sizeMin: '  ' })).toBe('/products');
    expect(productsFilterPath({ sizeMin: -5 })).toBe('/products');
    expect(productsFilterPath({ sizeMin: Number.NaN })).toBe('/products');
  });

  it('值做 URL 编码（中文系列名是旧链接的合法形态）', () => {
    expect(productsFilterPath({ series: '1条形' })).toBe(
      `/products?series=${encodeURIComponent('1条形')}`,
    );
    // 编码过的链接必须能被解析回原值，否则"旧链接兼容"是假的。
    const qs = productsFilterPath({ series: '1条形' }).split('?')[1];
    expect(new URLSearchParams(qs).get('series')).toBe('1条形');
  });

  it('搜索参数叫 search（与后端 /api/products?search= 对齐）', () => {
    expect(productsFilterPath({ search: 'hinge' })).toBe('/products?search=hinge');
    expect(productsFilterPath({ search: '  铰链  ' })).toBe(`/products?search=${encodeURIComponent('铰链')}`);
    // 空白搜索等于没有搜索，不能留下 search= 空参数（否则 URL 与"无筛选"不等价）。
    expect(productsFilterPath({ search: '' })).toBe('/products');
    expect(productsFilterPath({ search: '   ' })).toBe('/products');
  });

  it('超长 search 按原文保留，不 trim、不截断', () => {
    const padded = `${' '.repeat(PRODUCT_SEARCH_MAX_LENGTH)}k`;
    expect(padded.length).toBe(PRODUCT_SEARCH_MAX_LENGTH + 1);
    expect(new URLSearchParams(productsFilterPath({ search: padded }).split('?')[1]).get('search')).toBe(padded);
    const blanks = ' '.repeat(PRODUCT_SEARCH_MAX_LENGTH + 1);
    expect(new URLSearchParams(productsFilterPath({ search: blanks }).split('?')[1]).get('search')).toBe(blanks);
    expect(productsFilterPath({ search: 'k'.repeat(PRODUCT_SEARCH_MAX_LENGTH) })).toBe(
      `/products?search=${'k'.repeat(PRODUCT_SEARCH_MAX_LENGTH)}`,
    );
  });

  it('排序参数叫 sort；页码参数叫 page，且只在 >1 的整数时出现', () => {
    expect(productsFilterPath({ sort: 'code' })).toBe('/products?sort=code');
    expect(productsFilterPath({ page: 2 })).toBe('/products?page=2');
    // 第 1 页是默认值，不写进 URL（否则同一状态会有 /products 与 /products?page=1 两个地址）。
    expect(productsFilterPath({ page: 1 })).toBe('/products');
    expect(productsFilterPath({ page: 0 })).toBe('/products');
    expect(productsFilterPath({ page: -3 })).toBe('/products');
    expect(productsFilterPath({ page: Number.NaN })).toBe('/products');
    // 小数页码向下取整，避免出现 ?page=2.7 这种后端无法解析的值。
    expect(productsFilterPath({ page: 2.7 })).toBe('/products?page=2');
  });

  it('全部维度同时存在时顺序稳定：category → style → series → material → finish → install → sizeMin → sizeMax → search → sort → page', () => {
    const path = productsFilterPath({
      page: 3,
      sort: 'code',
      search: 'hinge',
      install: 'CLIP',
      finish: 'matte',
      material: 'steel',
      series: 'one-bar',
      style: 'MODERN_MINIMAL',
      category: 'HANDLE',
      sizeMin: 100,
      sizeMax: 500,
    });
    expect(path).toBe(
      '/products?category=HANDLE&style=MODERN_MINIMAL&series=one-bar&material=steel&finish=matte&install=CLIP&sizeMin=100&sizeMax=500&search=hinge&sort=code&page=3'
    );
    // 逆序传入也必须得到同一个字符串，否则同一状态会产出两个 URL。
    expect(
      productsFilterPath({
        sizeMax: 500,
        sizeMin: 100,
        install: 'CLIP',
        finish: 'matte',
        material: 'steel',
        series: 'one-bar',
        style: 'MODERN_MINIMAL',
        category: 'HANDLE',
        search: 'hinge',
        sort: 'code',
        page: 3,
      })
    ).toBe(path);
  });
});
