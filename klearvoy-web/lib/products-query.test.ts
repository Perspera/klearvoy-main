import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { SeriesItem } from './catalog';
import { isProductSearchTooLong, PRODUCT_SEARCH_MAX_LENGTH } from './product-search-limit';
import {
  DEFAULT_PRODUCT_SORT,
  PRODUCTS_PAGE_SIZE,
  PRODUCT_SORT_OPTIONS,
  buildProductsApiPath,
  filterKnownCodes,
  parseCodeList,
  parsePageParam,
  isInvertedSizeRange,
  parseProductQuery,
  parseSizeParam,
  resolveDictId,
  resolveProductSort,
  resolveSeriesId,
} from './products-query';

/**
 * `/products` 服务端查询的纯函数口径（Task C / T04）。
 *
 * 这些函数存在的理由就是"错了也不报错"：页码越界、排序字段不在白名单、系列 slug 没解析成
 * seriesId、材质用了显示名而不是代码、多值参数拼错、尺寸区间没收敛 —— 都不会抛异常，
 * 只会安静地显示错的数据或空列表。所以这里逐条把口径钉死。
 *
 * T04 新增七个维度（类目 / 结构系列 / 风格系列 / 材质 / 表面处理 / 安装方式 / 尺寸区间）后，
 * 这里补上：多值参数的解析（逗号 / 重复参数）、代码校验、代码→id 解析、尺寸收敛。
 */

/** 造一份系列字典夹具：译文带 `reviewStatus: 'reviewed'`（严格白名单，缺了不可读）。 */
const series = (items: { id: number; slug: string; zh?: string; en?: string }[]): SeriesItem[] =>
  items.map((item) => ({
    id: item.id,
    slug: item.slug,
    translations: {
      ...(item.zh ? { zh: { name: item.zh, reviewStatus: 'reviewed' } } : {}),
      ...(item.en ? { en: { name: item.en, reviewStatus: 'reviewed' } } : {}),
    },
  })) as unknown as SeriesItem[];

describe('PRODUCTS_PAGE_SIZE', () => {
  it('是正整数且集中定义（分页组件、页码换算、后端请求三处同值）', () => {
    expect(Number.isInteger(PRODUCTS_PAGE_SIZE)).toBe(true);
    expect(PRODUCTS_PAGE_SIZE).toBeGreaterThan(0);
  });
});

describe('resolveProductSort（排序白名单）', () => {
  it('newest → createdAt desc；code → companyCode asc', () => {
    expect(resolveProductSort('newest')).toMatchObject({ sortBy: 'createdAt', sortDir: 'desc' });
    expect(resolveProductSort('code')).toMatchObject({ sortBy: 'companyCode', sortDir: 'asc' });
  });

  it('非法 / 缺失一律回默认（与后端"非法值回退"同取向）', () => {
    const fallback = resolveProductSort(DEFAULT_PRODUCT_SORT);
    expect(resolveProductSort(null)).toBe(fallback);
    expect(resolveProductSort(undefined)).toBe(fallback);
    expect(resolveProductSort('')).toBe(fallback);
    expect(resolveProductSort('name')).toBe(fallback);
  });

  it('白名单里绝不出现 name（名称在翻译表，后端 SORTABLE_FIELDS 没有它）', () => {
    for (const option of PRODUCT_SORT_OPTIONS) {
      expect(option.sortBy).not.toBe('name');
    }
    expect(resolveProductSort('name').sortBy).not.toBe('name');
  });

  it('返回的 sortBy 只能落在后端白名单三值之内', () => {
    const allowed = new Set(['createdAt', 'updatedAt', 'companyCode']);
    for (const option of PRODUCT_SORT_OPTIONS) {
      expect(allowed.has(option.sortBy), `${option.value} 的 sortBy 越界`).toBe(true);
    }
  });
});

describe('parsePageParam（1 起页码，坏输入收敛到第 1 页）', () => {
  it('正常值原样解析（?page=2 就是第二页）', () => {
    expect(parsePageParam('1')).toBe(1);
    expect(parsePageParam('2')).toBe(2);
  });

  it('缺失 / 非数字 / 非正数一律第 1 页（避免 PageRequest.of(NaN) 抛错）', () => {
    expect(parsePageParam(undefined)).toBe(1);
    expect(parsePageParam('')).toBe(1);
    expect(parsePageParam('abc')).toBe(1);
    expect(parsePageParam('0')).toBe(1);
    expect(parsePageParam('-1')).toBe(1);
  });

  it('数组取首个（?page=1&page=2）', () => {
    expect(parsePageParam(['3', '9'])).toBe(3);
  });

  it('小数按 parseInt 取整（"2.7" → 2）', () => {
    expect(parsePageParam('2.7')).toBe(2);
  });
});

describe('parseCodeList（多值：逗号分隔或重复参数）', () => {
  it('逗号分隔', () => {
    expect(parseCodeList('AL,ST')).toEqual(['AL', 'ST']);
  });

  it('重复参数（数组）', () => {
    expect(parseCodeList(['AL', 'ST'])).toEqual(['AL', 'ST']);
  });

  it('两者混合，去重、去空白、保序', () => {
    expect(parseCodeList(['AL, ST', 'AL', '  WO '])).toEqual(['AL', 'ST', 'WO']);
  });

  it('空串 / 纯空白 / undefined 一律 []', () => {
    expect(parseCodeList(undefined)).toEqual([]);
    expect(parseCodeList('')).toEqual([]);
    expect(parseCodeList('  , , ')).toEqual([]);
  });
});

describe('parseSizeParam（尺寸收敛：非负数值，否则 null）', () => {
  it('正常数值原样解析（含小数）', () => {
    expect(parseSizeParam('199')).toBe(199);
    expect(parseSizeParam('199.5')).toBe(199.5);
    expect(parseSizeParam('0')).toBe(0);
  });

  it('缺失 / 非数字 / 负数一律 null（= 该维度不生效，而非 400）', () => {
    expect(parseSizeParam(undefined)).toBeNull();
    expect(parseSizeParam('')).toBeNull();
    expect(parseSizeParam('abc')).toBeNull();
    expect(parseSizeParam('-1')).toBeNull();
  });
});

describe('parseProductQuery（URL 参数 → 类型化查询）', () => {
  it('各字段解析：search 去空白、代码维度空串归一为 null/[]', () => {
    const query = parseProductQuery({
      search: '  hinge  ',
      series: 'one-bar',
      category: 'HANDLE',
      style: 'MODERN_MINIMAL',
      material: 'AL,ST',
      finish: 'MATTE_BLACK',
      install: 'CLIP',
      sizeMin: '100',
      sizeMax: '500',
      page: '2',
    });
    expect(query.search).toBe('hinge');
    expect(query.seriesSlug).toBe('one-bar');
    expect(query.categoryCode).toBe('HANDLE');
    expect(query.styleCode).toBe('MODERN_MINIMAL');
    expect(query.materialCodes).toEqual(['AL', 'ST']);
    expect(query.finishCodes).toEqual(['MATTE_BLACK']);
    expect(query.installCodes).toEqual(['CLIP']);
    expect(query.sizeMin).toBe(100);
    expect(query.sizeMax).toBe(500);
    expect(query.page).toBe(2);
  });

  it('缺省参数收敛为"无筛选 + 第 1 页 + 默认排序"', () => {
    const query = parseProductQuery({});
    expect(query.search).toBe('');
    expect(query.seriesSlug).toBeNull();
    expect(query.categoryCode).toBeNull();
    expect(query.styleCode).toBeNull();
    expect(query.materialCodes).toEqual([]);
    expect(query.finishCodes).toEqual([]);
    expect(query.installCodes).toEqual([]);
    expect(query.sizeMin).toBeNull();
    expect(query.sizeMax).toBeNull();
    expect(query.page).toBe(1);
    expect(query.sort).toBe(resolveProductSort(DEFAULT_PRODUCT_SORT));
  });

  it('只有空白的单值维度视为未给（不能产生空筛选）', () => {
    const query = parseProductQuery({ series: '   ', category: '\t', style: '  ' });
    expect(query.seriesSlug).toBeNull();
    expect(query.categoryCode).toBeNull();
    expect(query.styleCode).toBeNull();
  });

  it('sort 走白名单解析', () => {
    expect(parseProductQuery({ sort: 'code' }).sort.sortBy).toBe('companyCode');
    expect(parseProductQuery({ sort: 'bogus' }).sort).toBe(resolveProductSort(DEFAULT_PRODUCT_SORT));
  });
});

describe('resolveSeriesId（URL slug → 后端 seriesId）', () => {
  const dict = series([
    { id: 1, slug: 'one-bar', zh: '1条形' },
    { id: 2, slug: 'gola-c', zh: 'Gola C型' },
    { id: 3, slug: '', zh: '隐藏式拉手' },
  ]);

  it('按 slug 解析出 id', () => {
    expect(resolveSeriesId(dict, 'one-bar')).toBe(1);
    expect(resolveSeriesId(dict, 'gola-c')).toBe(2);
  });

  it('旧数据没有 slug 时按中文名解析（兼容 ?series=隐藏式拉手）', () => {
    expect(resolveSeriesId(dict, '隐藏式拉手')).toBe(3);
  });

  it('解析不到 / 空键返回 null = 不按系列筛（脏 URL 不产生空列表）', () => {
    expect(resolveSeriesId(dict, 'not-a-series')).toBeNull();
    expect(resolveSeriesId(dict, null)).toBeNull();
    expect(resolveSeriesId(dict, '')).toBeNull();
    expect(resolveSeriesId([], 'one-bar')).toBeNull();
  });
});

describe('resolveDictId（类目/风格系列：code → id）', () => {
  const dict = [
    { id: 10, code: 'HANDLE' },
    { id: 20, code: 'FUNCTIONAL' },
  ];

  it('命中的代码解析出 id', () => {
    expect(resolveDictId(dict, 'HANDLE')).toBe(10);
    expect(resolveDictId(dict, 'FUNCTIONAL')).toBe(20);
  });

  it('未命中 / 空值返回 null（脏 URL 不产生空列表）', () => {
    expect(resolveDictId(dict, 'handle')).toBeNull(); // 不做大小写归一
    expect(resolveDictId(dict, 'NOPE')).toBeNull();
    expect(resolveDictId(dict, null)).toBeNull();
    expect(resolveDictId([], 'HANDLE')).toBeNull();
  });
});

describe('filterKnownCodes（多值代码必须命中字典）', () => {
  const dict = [{ code: 'AL' }, { code: 'ST' }, { code: 'WO' }];

  it('只保留命中字典的代码（保序）', () => {
    expect(filterKnownCodes(dict, ['ST', 'AL'])).toEqual(['ST', 'AL']);
  });

  it('未命中 / 大小写不符 / 空数组一律剔除（脏 URL 不产生空列表）', () => {
    expect(filterKnownCodes(dict, ['al'])).toEqual([]);
    expect(filterKnownCodes(dict, ['NOPE'])).toEqual([]);
    expect(filterKnownCodes(dict, [])).toEqual([]);
    expect(filterKnownCodes([], ['AL'])).toEqual([]);
  });
});

describe('isProductSearchTooLong（公开搜索按原文长度，不先 trim）', () => {
  it('刚好 200 放行，201 以及空格垫长都拦住', () => {
    expect(PRODUCT_SEARCH_MAX_LENGTH).toBe(200);
    expect(isProductSearchTooLong(null)).toBe(false);
    expect(isProductSearchTooLong(undefined)).toBe(false);
    expect(isProductSearchTooLong('')).toBe(false);
    expect(isProductSearchTooLong('k'.repeat(PRODUCT_SEARCH_MAX_LENGTH))).toBe(false);
    expect(isProductSearchTooLong(' '.repeat(PRODUCT_SEARCH_MAX_LENGTH))).toBe(false);
    expect(isProductSearchTooLong('k'.repeat(PRODUCT_SEARCH_MAX_LENGTH + 1))).toBe(true);
    expect(isProductSearchTooLong(' '.repeat(PRODUCT_SEARCH_MAX_LENGTH + 1))).toBe(true);
    // trim 后只剩 200 个 k，仍按原文 201 拒绝。
    expect(isProductSearchTooLong(` ${'k'.repeat(PRODUCT_SEARCH_MAX_LENGTH)}`)).toBe(true);
  });

  it('产品页在发请求前用原文长度拦截，且不截断关键字', () => {
    const page = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../app/products/page.tsx'),
      'utf8',
    );
    const guard = page.indexOf('isProductSearchTooLong(rawSearch)');
    const request = page.indexOf('buildProductsApiPath(');
    expect(guard).toBeGreaterThan(-1);
    expect(request).toBeGreaterThan(guard);
    expect(page).not.toContain('rawSearch.trim(');
    expect(page).not.toContain('rawSearch.slice(');
    expect(page).not.toContain('search.slice(');
  });
});

describe('isInvertedSizeRange（两端都有且下限大于上限）', () => {
  it('min 大于 max 为真；相等、只给一端、两端都空为假', () => {
    expect(isInvertedSizeRange(200, 10)).toBe(true);
    expect(isInvertedSizeRange(10.5, 10)).toBe(true);
    expect(isInvertedSizeRange(100, 100)).toBe(false);
    expect(isInvertedSizeRange(10, 200)).toBe(false);
    expect(isInvertedSizeRange(100, null)).toBe(false);
    expect(isInvertedSizeRange(null, 100)).toBe(false);
    expect(isInvertedSizeRange(null, null)).toBe(false);
  });

  it('产品页在发请求前拦住颠倒区间，字段仍用解析后的两端', () => {
    const page = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../app/products/page.tsx'),
      'utf8',
    );
    const guard = page.indexOf('isInvertedSizeRange(query.sizeMin, query.sizeMax)');
    const request = page.indexOf('buildProductsApiPath(');
    expect(guard).toBeGreaterThan(-1);
    expect(request).toBeGreaterThan(guard);
    // 拦住之后仍把两端交给页面，不能在返回前把它们清空。
    const earlyReturn = page.indexOf('return empty;', guard);
    expect(earlyReturn).toBeGreaterThan(guard);
    expect(earlyReturn).toBeLessThan(request);
  });
});

describe('buildProductsApiPath（拼后端请求；1 起页码 → 后端 0 起 index）', () => {
  it('始终带 page/size/sortBy/sortDir；size 用集中常量', () => {
    const path = buildProductsApiPath({ page: 1, sortBy: 'createdAt', sortDir: 'desc' });
    const params = new URLSearchParams(path.split('?')[1]);
    expect(path.startsWith('/api/products?')).toBe(true);
    expect(params.get('page')).toBe('0');
    expect(params.get('size')).toBe(String(PRODUCTS_PAGE_SIZE));
    expect(params.get('sortBy')).toBe('createdAt');
    expect(params.get('sortDir')).toBe('desc');
  });

  it('页码转换：前端 1 起 → 后端 0 起 index（第 3 页 → index 2）', () => {
    const params = new URLSearchParams(
      buildProductsApiPath({ page: 3, sortBy: 'createdAt', sortDir: 'desc' }).split('?')[1]
    );
    expect(params.get('page')).toBe('2');
  });

  it('单值维度（categoryId/styleId/seriesId）只在有值时出现', () => {
    const bare = buildProductsApiPath({ page: 1, sortBy: 'createdAt', sortDir: 'desc' });
    expect(bare).not.toContain('categoryId=');
    expect(bare).not.toContain('styleId=');
    expect(bare).not.toContain('seriesId=');

    const full = buildProductsApiPath({
      page: 2,
      search: 'hinge',
      categoryId: 10,
      styleId: 20,
      seriesId: 7,
      sortBy: 'companyCode',
      sortDir: 'asc',
    });
    const params = new URLSearchParams(full.split('?')[1]);
    expect(params.get('page')).toBe('1'); // 第 2 页 → 后端 index 1
    expect(params.get('search')).toBe('hinge');
    expect(params.get('categoryId')).toBe('10');
    expect(params.get('styleId')).toBe('20');
    expect(params.get('seriesId')).toBe('7');
    expect(params.get('sortBy')).toBe('companyCode');
    expect(params.get('sortDir')).toBe('asc');
  });

  it('多值维度（materialCodes/finishCodes/installCodes）用重复参数', () => {
    const path = buildProductsApiPath({
      page: 1,
      materialCodes: ['AL', 'ST'],
      finishCodes: ['MATTE_BLACK'],
      installCodes: ['CLIP', 'SCREW'],
      sortBy: 'createdAt',
      sortDir: 'desc',
    });
    const params = new URLSearchParams(path.split('?')[1]);
    expect(params.getAll('materialCodes')).toEqual(['AL', 'ST']);
    expect(params.getAll('finishCodes')).toEqual(['MATTE_BLACK']);
    expect(params.getAll('installCodes')).toEqual(['CLIP', 'SCREW']);
  });

  it('尺寸区间只在有限数时出现', () => {
    const path = buildProductsApiPath({ page: 1, sizeMin: 100, sizeMax: 500, sortBy: 'createdAt', sortDir: 'desc' });
    const params = new URLSearchParams(path.split('?')[1]);
    expect(params.get('sizeMin')).toBe('100');
    expect(params.get('sizeMax')).toBe('500');

    const none = buildProductsApiPath({ page: 1, sizeMin: null, sizeMax: null, sortBy: 'createdAt', sortDir: 'desc' });
    expect(none).not.toContain('sizeMin=');
    expect(none).not.toContain('sizeMax=');
  });

  it('空白 search 不写进请求；非有限数（NaN）的 id/尺寸不写', () => {
    const path = buildProductsApiPath({
      page: 1,
      search: '   ',
      categoryId: Number.NaN,
      styleId: Number.POSITIVE_INFINITY,
      seriesId: Number.NaN,
      sizeMin: Number.NaN,
      sortBy: 'createdAt',
      sortDir: 'desc',
    });
    expect(path).not.toContain('search=');
    expect(path).not.toContain('categoryId=');
    expect(path).not.toContain('styleId=');
    expect(path).not.toContain('seriesId=');
    expect(path).not.toContain('sizeMin=');
  });

  it('非法页码兜底成后端 index 0（防御性；正常链路已由 parsePageParam 收敛）', () => {
    const fromZero = new URLSearchParams(
      buildProductsApiPath({ page: 0, sortBy: 'createdAt', sortDir: 'desc' }).split('?')[1]
    );
    expect(fromZero.get('page')).toBe('0');
    const fromNaN = new URLSearchParams(
      buildProductsApiPath({ page: Number.NaN, sortBy: 'createdAt', sortDir: 'desc' }).split('?')[1]
    );
    expect(fromNaN.get('page')).toBe('0');
  });
});
