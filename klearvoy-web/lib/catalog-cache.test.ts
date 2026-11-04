// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * `lib/catalog.ts` 的模块级缓存：**失败语义**与**基地址来源**。
 *
 * 为什么单独一个文件：缓存是模块级 `let`，每个用例必须 `resetModules` 后重新 import，
 * 与 `catalog.test.ts` 里那 92 条纯函数用例的环境假设不同（那些不需要 fetch）。
 *
 * 两条要钉住的事，都是"看起来没坏、其实坏了"的形态：
 * 1. **失败曾被永久缓存**：`getJson` 把所有失败折成 `null` 且从不 reject，`.then` 里一句
 *    `Array.isArray(list) ? … : []` 就把"失败"固化成 `[]` 并缓存 —— 首屏那一次抖动会让
 *    首页系列磁贴与页脚产品列在**整个标签页生命周期内**为空。
 * 2. **基地址曾写死相对路径**：今天两个消费方都是 `'use client'` 组件，所以侥幸能跑；
 *    一旦有人把取数挪进服务端组件，`fetch('/api/…')` 在空 base 下抛 `Failed to parse URL`，
 *    又被同一个 `catch` 吞成空数组。
 */

async function loadCatalog() {
  vi.resetModules();
  return import('./catalog');
}

function okEnvelope(data: unknown) {
  return { ok: true, json: async () => ({ success: true, data }) };
}

function failedResponse() {
  return { ok: false, status: 500, json: async () => ({}) };
}

/** `hasReadableName` 只认 `reviewStatus === 'reviewed'` 的条目，别漏。 */
const SERIES = [
  { id: 1, slug: 's1', translations: { zh: { name: '系列一', reviewStatus: 'reviewed' } } },
];

describe('catalog 模块级缓存', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('首次失败不进缓存：再次调用会重新发请求', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(failedResponse()).mockResolvedValueOnce(okEnvelope(SERIES));
    vi.stubGlobal('fetch', fetchMock);

    const { fetchSeries } = await loadCatalog();
    expect(await fetchSeries()).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // 关键断言：第二次必须真的再发一次请求（旧实现这里恒为 1，且永远返回 []）
    expect(await fetchSeries()).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('成功结果仍然只取一次（缓存本身没被顺手拆掉）', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okEnvelope(SERIES));
    vi.stubGlobal('fetch', fetchMock);

    const { fetchSeries } = await loadCatalog();
    await fetchSeries();
    await fetchSeries();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('显式失效入口能清掉成功缓存：调用方主动要求取新数据时不必等整页刷新', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okEnvelope(SERIES));
    vi.stubGlobal('fetch', fetchMock);

    const { fetchSeries, invalidateCatalogCache } = await loadCatalog();
    await fetchSeries();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // 没有失效入口时，缓存成功后在整个标签页生命周期内都不会再发请求
    invalidateCatalogCache();
    await fetchSeries();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('成功缓存超过 TTL 后自动失效：不必等显式 invalidate', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValue(okEnvelope(SERIES));
    vi.stubGlobal('fetch', fetchMock);

    const { fetchSeries } = await loadCatalog();
    await fetchSeries();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // 60s TTL：过期后再调用必须能拿到新数据（旧实现在整个标签页生命周期内复用同一份）。
    vi.advanceTimersByTime(61_000);
    await fetchSeries();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('产品列表同理：失败后重试，成功即缓存', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(failedResponse())
      .mockResolvedValueOnce(okEnvelope({ content: [] }));
    vi.stubGlobal('fetch', fetchMock);

    const { fetchProducts } = await loadCatalog();
    expect(await fetchProducts()).toEqual([]);
    await fetchProducts();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('产品列表的条数是模块常量，不再有"只生效一次"的形参', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okEnvelope({ content: [] }));
    vi.stubGlobal('fetch', fetchMock);

    const { fetchProducts } = await loadCatalog();
    await fetchProducts();
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('size=200'), expect.anything());
  });

  it('服务端（无 window）用绝对地址取数，而不是空串拼出的相对路径', async () => {
    // `typeof window === 'undefined'` 是判据，所以把 window 置空即可模拟服务端。
    vi.stubGlobal('window', undefined);
    const fetchMock = vi.fn().mockResolvedValue(okEnvelope(SERIES));
    vi.stubGlobal('fetch', fetchMock);

    const { fetchSeries } = await loadCatalog();
    await fetchSeries();

    // 旧实现在这里拿到的是 '/api/series' —— 服务端 fetch 会抛 Failed to parse URL
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/^http:\/\//), expect.anything());
  });

  const handleProduct = {
    seriesSlug: '',
    seriesTranslations: {},
    images: ['/legacy/nope.png'],
    imagePath: '/legacy/cover.png',
    productImages: [{ imagePath: '/struct/handle.png', isCover: true }],
    category: {
      code: 'HANDLE',
      sortOrder: 1,
      translations: { zh: { name: '拉手', reviewStatus: 'reviewed' } },
    },
  };

  it('首页磁贴：多数产品无系列时只拉产品，封面来自 productImages，服务端用绝对地址', async () => {
    vi.stubGlobal('window', undefined);
    const fetchMock = vi.fn(async (url: string) => {
      const path = String(url);
      if (path.includes('/api/series')) throw new Error(`类目磁贴不应请求系列字典：${path}`);
      expect(path.startsWith('http://')).toBe(true);
      expect(path).toContain('/api/products?');
      expect(path).toContain('page=0');
      expect(path).toContain('size=500');
      return okEnvelope({
        content: [handleProduct, { ...handleProduct, productImages: [], images: [], imagePath: null }],
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { fetchHomeTiles } = await loadCatalog();
    const tiles = await fetchHomeTiles();
    expect(tiles[0]).toMatchObject({
      kind: 'category',
      key: 'HANDLE',
      href: '/products?category=HANDLE',
      count: 2,
      image: '/struct/handle.png',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('首页磁贴翻过满页，不在 size=200 处截断', async () => {
    vi.stubGlobal('window', undefined);
    const functional = {
      ...handleProduct,
      images: [],
      imagePath: null,
      productImages: [{ imagePath: '/struct/functional.png', isCover: true }],
      category: {
        code: 'FUNCTIONAL',
        sortOrder: 2,
        translations: { zh: { name: '功能五金', reviewStatus: 'reviewed' } },
      },
    };
    const fetchMock = vi.fn(async (url: string) => {
      const path = String(url);
      if (path.includes('page=1')) return okEnvelope({ content: [functional] });
      if (path.includes('page=0')) return okEnvelope({ content: Array.from({ length: 500 }, () => handleProduct) });
      throw new Error(path);
    });
    vi.stubGlobal('fetch', fetchMock);

    const { fetchHomeTiles } = await loadCatalog();
    const tiles = await fetchHomeTiles();
    expect(tiles.map((tile) => tile.key)).toEqual(['HANDLE', 'FUNCTIONAL']);
    expect(tiles[0]?.count).toBe(500);
    expect(tiles[1]?.image).toBe('/struct/functional.png');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('首页磁贴第一页失败不进缓存', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(failedResponse()).mockResolvedValueOnce(okEnvelope({ content: [] }));
    vi.stubGlobal('fetch', fetchMock);

    const { fetchHomeTiles } = await loadCatalog();
    expect(await fetchHomeTiles()).toEqual([]);
    expect(await fetchHomeTiles()).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
