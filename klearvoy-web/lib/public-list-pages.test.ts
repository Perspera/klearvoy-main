import { describe, expect, it, vi } from 'vitest';
import {
  QUERY_GUARD_MAX_SIZE,
  collectPublicPages,
  loadSeriesProducts,
} from './public-list-pages';

describe('collectPublicPages（按 QueryGuard 单页上限翻页）', () => {
  it('满页之后继续要下一页，size 始终是 500', async () => {
    const loadPage = vi.fn(async (page: number, size: number) => {
      if (size !== QUERY_GUARD_MAX_SIZE) return null;
      if (page === 0) return Array.from({ length: QUERY_GUARD_MAX_SIZE }, (_, i) => i + 1);
      if (page === 1) return [QUERY_GUARD_MAX_SIZE + 1, QUERY_GUARD_MAX_SIZE + 2];
      return [];
    });

    const items = await collectPublicPages(loadPage);

    expect(items).toHaveLength(QUERY_GUARD_MAX_SIZE + 2);
    expect(items.at(-1)).toBe(QUERY_GUARD_MAX_SIZE + 2);
    expect(loadPage).toHaveBeenCalledTimes(2);
    expect(loadPage).toHaveBeenNthCalledWith(1, 0, 500);
    expect(loadPage).toHaveBeenNthCalledWith(2, 1, 500);
  });

  it('第一页不满就停，不再请求后面的页', async () => {
    const loadPage = vi.fn(async () => [1, 2]);

    const items = await collectPublicPages(loadPage);

    expect(items).toEqual([1, 2]);
    expect(loadPage).toHaveBeenCalledTimes(1);
  });
});

describe('loadSeriesProducts（系列页产品列表）', () => {
  it('seriesId 列表按页取全，请求里的 size 是 QueryGuard 上限而不是调用方随便填的大数', async () => {
    const pageSize = QUERY_GUARD_MAX_SIZE;
    const fetchJson = vi.fn(async (path: string) => {
      const params = new URL(path, 'http://local').searchParams;
      expect(params.get('seriesId')).toBe('7');
      expect(params.get('size')).toBe('500');
      const page = params.get('page');
      if (page === '0') {
        return {
          content: Array.from({ length: pageSize }, (_, i) => ({ id: i + 1 })),
          totalElements: pageSize + 1,
        };
      }
      if (page === '1') {
        return { content: [{ id: pageSize + 1 }], totalElements: pageSize + 1 };
      }
      return { content: [], totalElements: pageSize + 1 };
    });

    const products = await loadSeriesProducts(7, fetchJson);

    expect(products.map((p) => p.id)).toEqual([
      ...Array.from({ length: pageSize }, (_, i) => i + 1),
      pageSize + 1,
    ]);
    expect(fetchJson).toHaveBeenCalledTimes(2);
    expect(fetchJson.mock.calls.some(([path]) => String(path).includes('size=1000000'))).toBe(false);
  });
});
