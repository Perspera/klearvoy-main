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
import { productDisplayName, productImages, productSpecs } from './catalog';

/** 只想测某个字段时用它补上一个占位 id，避免每个用例都写一遍。 */
const p = (fields: Omit<Partial<CatalogProduct>, 'id'>): CatalogProduct => ({ id: 1, ...fields });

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
      const value = products.customize;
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
      expect(news.inquireMessage, `${lang}.news.inquireMessage`).toContain('\n');
      expect(news.inquireMessage.split('\n').length, `${lang}.news.inquireMessage`).toBeGreaterThan(1);
    }
  });
});

/**
 * 死 key 回归锁。
 *
 * 这些 key 属于 Sanity 时代写死的静态内容（项目早已改为后端 CMS，见
 * `docx/优化执行记录-第二轮.md` §2.1 移除 `app/products/data.ts` 那次）：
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

describe('productDisplayName（取名双向回退）', () => {
  it('按语言取对应字段', () => {
    const product = p({ nameCn: '铰链', nameEn: 'Hinge', companyCode: 'H-1' });
    expect(productDisplayName(product, 'zh')).toBe('铰链');
    expect(productDisplayName(product, 'en')).toBe('Hinge');
    expect(productDisplayName(product, 'ru')).toBe('Hinge');
  });

  it('中文名缺失时英文侧回退（旧实现会渲染 undefined）', () => {
    expect(productDisplayName(p({ nameCn: '', nameEn: 'Hinge' }), 'zh')).toBe('Hinge');
    expect(productDisplayName(p({ nameCn: undefined, nameEn: 'Hinge' }), 'zh')).toBe('Hinge');
  });

  it('英文名缺失时中文侧回退', () => {
    expect(productDisplayName(p({ nameCn: '铰链', nameEn: '' }), 'en')).toBe('铰链');
    expect(productDisplayName(p({ nameCn: '铰链', nameEn: null }), 'en')).toBe('铰链');
  });

  it('两侧都空时回退到公司编码，绝不为空', () => {
    expect(productDisplayName(p({ nameCn: '', nameEn: '', companyCode: 'C-9' }), 'en')).toBe('C-9');
  });

  it('全空时返回空串而不是 undefined/null（渲染层不出现字面量）', () => {
    const result = productDisplayName(p({}), 'en');
    expect(result).toBe('');
    expect(result).not.toBe('undefined');
  });

  it('去掉首尾空白，避免"只有空格"的名字被当成有值', () => {
    expect(productDisplayName(p({ nameCn: '  铰链  ', nameEn: 'Hinge' }), 'zh')).toBe('铰链');
    expect(productDisplayName(p({ nameCn: '   ', nameEn: 'Hinge' }), 'zh')).toBe('Hinge');
  });
});

describe('productImages（图集取值与清洗）', () => {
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

  it('顺序固定为 系列 → 材质 → 安装方式 → 子类型', () => {
    const specs = productSpecs(
      p({
        seriesName: '隐藏式',
        material: 'WO',
        materialName: '实木',
        installationMethod: 'CLIP',
        installationMethodName: '卡扣安装',
        subtype: 'Gola C型',
      }),
      fakeT
    );
    expect(specs.map((s) => s.key)).toEqual(['series', 'material', 'installation', 'subtype']);
    expect(specs.map((s) => s.value)).toEqual(['隐藏式', '实木', '卡扣安装', 'Gola C型']);
  });

  it('缺值的项不产出（不渲染空槽）', () => {
    const specs = productSpecs(p({ seriesName: '隐藏式', material: 'WO' }), fakeT);
    expect(specs.map((s) => s.key)).toEqual(['series', 'material']);
  });

  it('优先用字典中文名，缺失时退回原始代码', () => {
    const specs = productSpecs(p({ material: 'WO', installationMethod: 'CLIP' }), fakeT);
    expect(specs.find((s) => s.key === 'material')?.value).toBe('WO');
    expect(specs.find((s) => s.key === 'installation')?.value).toBe('CLIP');
  });

  it('只有空白字符的值视为缺失', () => {
    const specs = productSpecs(p({ seriesName: '   ', material: '  ', subtype: 'Gola' }), fakeT);
    expect(specs.map((s) => s.key)).toEqual(['subtype']);
  });

  it('label 走传入的 t 函数（文案语言由调用方决定）', () => {
    const specs = productSpecs(p({ seriesName: 'x' }), fakeT);
    expect(specs[0].label).toBe('label:productDetail.series');
  });
});
