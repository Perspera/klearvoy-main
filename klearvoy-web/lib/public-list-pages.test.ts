import { describe, expect, it, vi } from 'vitest';
import { MAX_PUBLIC_LIST_PAGES, QUERY_GUARD_MAX_SIZE, collectPublicPages } from './public-list-pages';

describe('collectPublicPages（按 QueryGuard 单页上限翻页）', () => {
  it('页数上限提高到 200（10 万条），仍低于后端 MAX_PAGE', () => {
    expect(MAX_PUBLIC_LIST_PAGES).toBe(200);
    expect(MAX_PUBLIC_LIST_PAGES).toBeLessThan(10_000);
  });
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
