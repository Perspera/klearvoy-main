import { describe, expect, it } from 'vitest';
import type { SeriesItem } from './catalog';
import {
  DEFAULT_PRODUCT_SORT,
  PRODUCTS_PAGE_SIZE,
  PRODUCT_SORT_OPTIONS,
  buildProductsApiPath,
  isKnownMaterial,
  parsePageParam,
  parseProductQuery,
  resolveProductSort,
  resolveSeriesId,
} from './products-query';

/**
 * `/products` 服务端查询的纯函数口径（Task C）。
 *
 * 这些函数存在的理由就是"错了也不报错"：页码越界、排序字段不在白名单、系列 slug 没解析成
 * seriesId、材质用了显示名而不是代码 —— 四种坏法都不会抛异常，只会安静地显示错的数据或空列表。
 * 所以这里逐条把口径钉死。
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
    // 直接传 name 也必须落到默认项，而不是透传。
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

describe('parseProductQuery（URL 参数 → 类型化查询）', () => {
  it('各字段解析：search 去空白、series/category 空串归一为 null', () => {
    const query = parseProductQuery({ search: '  hinge  ', series: 'one-bar', category: 'steel', page: '2' });
    expect(query.search).toBe('hinge');
    expect(query.seriesSlug).toBe('one-bar');
    expect(query.materialCode).toBe('steel');
    expect(query.page).toBe(2);
  });

  it('缺省参数收敛为"无筛选 + 第 1 页 + 默认排序"', () => {
    const query = parseProductQuery({});
    expect(query.search).toBe('');
    expect(query.seriesSlug).toBeNull();
    expect(query.materialCode).toBeNull();
    expect(query.page).toBe(1);
    expect(query.sort).toBe(resolveProductSort(DEFAULT_PRODUCT_SORT));
  });

  it('只有空白的 series/category 视为未给（不能产生空筛选）', () => {
    const query = parseProductQuery({ series: '   ', category: '\t' });
    expect(query.seriesSlug).toBeNull();
    expect(query.materialCode).toBeNull();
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

describe('isKnownMaterial（材质必须用后端代码）', () => {
  const materials = [{ code: 'steel' }, { code: 'wood' }];

  it('命中的代码返回 true', () => {
    expect(isKnownMaterial(materials, 'steel')).toBe(true);
  });

  it('未命中 / 空值返回 false（脏 URL 不产生空列表）', () => {
    expect(isKnownMaterial(materials, 'Steel')).toBe(false); // 不做大小写归一
    expect(isKnownMaterial(materials, '不锈钢')).toBe(false); // 显示名不是代码
    expect(isKnownMaterial(materials, null)).toBe(false);
    expect(isKnownMaterial(materials, '')).toBe(false);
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

  it('search / category / seriesId 只在有值时出现', () => {
    const bare = buildProductsApiPath({ page: 1, sortBy: 'createdAt', sortDir: 'desc' });
    expect(bare).not.toContain('search=');
    expect(bare).not.toContain('category=');
    expect(bare).not.toContain('seriesId=');

    const full = buildProductsApiPath({
      page: 2,
      search: 'hinge',
      material: 'steel',
      seriesId: 7,
      sortBy: 'companyCode',
      sortDir: 'asc',
    });
    const params = new URLSearchParams(full.split('?')[1]);
    expect(params.get('page')).toBe('1'); // 第 2 页 → 后端 index 1
    expect(params.get('search')).toBe('hinge');
    expect(params.get('category')).toBe('steel');
    expect(params.get('seriesId')).toBe('7');
    expect(params.get('sortBy')).toBe('companyCode');
    expect(params.get('sortDir')).toBe('asc');
  });

  it('空白 search / material 不写进请求；seriesId 非有限数不写', () => {
    const path = buildProductsApiPath({
      page: 1,
      search: '   ',
      material: '',
      seriesId: Number.NaN,
      sortBy: 'createdAt',
      sortDir: 'desc',
    });
    expect(path).not.toContain('search=');
    expect(path).not.toContain('category=');
    expect(path).not.toContain('seriesId=');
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
