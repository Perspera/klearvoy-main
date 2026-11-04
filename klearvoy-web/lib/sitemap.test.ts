import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * sitemap 收录守卫（OP-24）。
 *
 * 系列页的价值全在"能被单独收录"上：页面做得再完整，只要 sitemap 里没有它、
 * 站内也没有指向它的链接，搜索引擎就没有理由抓它。而这类遗漏**不会报错**——
 * `/series/one-bar` 手工打开是好的，只有去看 sitemap 才发现少了。
 *
 * 所以这里对 `app/sitemap.ts` 做行为断言（而不是扫源码找字符串）：
 * mock 掉 `fetchApi`，跑真实的 sitemap 函数，检查输出里有没有系列页。
 */

vi.mock('@/lib/server-api', () => ({ fetchApi: vi.fn() }));

import { fetchApi } from '@/lib/server-api';
import sitemap, { revalidate } from '@/app/sitemap';

function ok(payload: unknown): Response {
  return { ok: true, json: async () => payload } as unknown as Response;
}

function httpError(): Response {
  return { ok: false, json: async () => ({}) } as unknown as Response;
}

/**
 * 系列字典：一个有 slug、一个没有（V2 迁移前的旧数据）。名称已随 B11 迁到 `translations`。
 *
 * ⚠️ 每条译文带 `reviewStatus: 'reviewed'`：取值口径是**严格白名单**（只有显式 reviewed 可读），
 * 缺了它这个"没有 slug 的旧系列"会被当成不可读而收不到中文名键，sitemap 就会漏掉它——
 * 那是夹具没对齐口径，不是收录逻辑的问题。
 */
const SERIES = [
  {
    id: 1,
    slug: 'one-bar',
    translations: {
      zh: { name: '1条形', reviewStatus: 'reviewed' },
      en: { name: '1-Bar Handle Series', reviewStatus: 'reviewed' },
    },
  },
  { id: 3, slug: '', translations: { zh: { name: '隐藏式拉手', reviewStatus: 'reviewed' } } },
];

const PRODUCTS = {
  success: true,
  data: {
    content: [
      // 两条 updatedAt 不同，且 createdAt 相同：lastModified 必须取 updatedAt，不能取共同的 createdAt，更不能取「现在」。
      { id: 7, updatedAt: '2020-01-15T00:00:00.000Z', createdAt: '2019-01-01T00:00:00.000Z' },
      { id: 8, updatedAt: '2021-06-20T12:30:00.000Z', createdAt: '2019-01-01T00:00:00.000Z' },
      // 时间字段无法解析时不能退回 new Date()。
      { id: 9, updatedAt: 'not-a-date' },
    ],
    totalElements: 3,
  },
};

/**
 * 新闻与案例的公开列表（OP-09）。
 *
 * ⚠️ **B13 起这两个端点返回 Spring `Page`** —— 条目在 `data.content` 里，不再是裸数组；
 * sitemap 会翻页取全（只取第一页会**静默丢掉**其余详情页的 URL）。这里给一页即可：
 * `content.length < size` 时循环即停。
 *
 * 案例里故意放一个 `id: 0` —— 主键从 1 起，0 是"形状对但无意义"的那种脏数据，
 * 收录它只会产出一条 404 的 URL。
 */
const NEWS = {
  success: true,
  data: {
    content: [
      // 同时有 updatedAt 与 publishedAt 时，lastModified 用更新时间。
      { id: 11, updatedAt: '2022-02-02T00:00:00.000Z', publishedAt: '2022-01-01T00:00:00.000Z' },
      // 没有 updatedAt 时用 publishedAt，而不是更早的 createdAt。
      { id: 12, publishedAt: '2023-03-03T00:00:00.000Z', createdAt: '2023-01-01T00:00:00.000Z' },
    ],
    totalElements: 2,
    totalPages: 1,
  },
};
const CASES = {
  success: true,
  data: {
    content: [
      { id: 3, updatedAt: '2024-04-04T00:00:00.000Z', createdAt: '2024-01-01T00:00:00.000Z' },
      // 没有 updatedAt 时用 createdAt。id 0 仍是脏数据，不能因为带了时间就被收录。
      { id: 4, createdAt: '2024-05-05T00:00:00.000Z' },
      { id: 0, updatedAt: '2024-08-02T00:00:00.000Z' },
    ],
    totalElements: 3,
    totalPages: 1,
  },
};

function mockApi({
  seriesFails = false,
  newsFails = false,
  casesFails = false,
}: { seriesFails?: boolean; newsFails?: boolean; casesFails?: boolean } = {}) {
  vi.mocked(fetchApi).mockImplementation(async (path: string) => {
    if (path.startsWith('/api/products')) return ok(PRODUCTS);
    if (path.startsWith('/api/series')) {
      if (seriesFails) throw new Error('服务端取数超时（10s）：/api/series');
      return ok({ success: true, data: SERIES });
    }
    if (path.startsWith('/api/public/news')) {
      if (newsFails) throw new Error('服务端取数超时（10s）：/api/public/news');
      return ok(NEWS);
    }
    if (path.startsWith('/api/public/cases')) {
      if (casesFails) throw new Error('服务端取数超时（10s）：/api/public/cases');
      return ok(CASES);
    }
    return httpError();
  });
}

describe('sitemap 收录（OP-24）', () => {
  beforeEach(() => {
    vi.mocked(fetchApi).mockReset();
  });

  it('系列页与产品详情页都进 sitemap', async () => {
    mockApi();
    const urls = (await sitemap()).map((e) => e.url);

    expect(urls.some((u) => u.endsWith('/series/one-bar')), '有 slug 的系列必须被收录').toBe(true);
    expect(urls.some((u) => u.endsWith('/products/7')), '产品详情页的收录不能被这次改动弄丢').toBe(true);
    expect(urls.some((u) => u.endsWith('/products')), '静态页仍在').toBe(true);
  });

  it('产品超过 QueryGuard 单页上限时继续翻页，第二页的详情也进 sitemap', async () => {
    const pageSize = 500;
    const firstPage = Array.from({ length: pageSize }, (_, i) => ({ id: i + 1 }));
    const secondPage = [{ id: pageSize + 1 }, { id: pageSize + 2 }];
    const requested: string[] = [];
    vi.mocked(fetchApi).mockImplementation(async (path: string) => {
      requested.push(path);
      if (path.startsWith('/api/products')) {
        const page = new URL(path, 'http://local').searchParams.get('page');
        const size = new URL(path, 'http://local').searchParams.get('size');
        if (size !== String(pageSize)) return httpError();
        if (page === '0') {
          return ok({ success: true, data: { content: firstPage, totalElements: pageSize + 2 } });
        }
        if (page === '1') {
          return ok({ success: true, data: { content: secondPage, totalElements: pageSize + 2 } });
        }
        return ok({ success: true, data: { content: [], totalElements: pageSize + 2 } });
      }
      if (path.startsWith('/api/series')) return ok({ success: true, data: SERIES });
      if (path.startsWith('/api/public/news')) return ok(NEWS);
      if (path.startsWith('/api/public/cases')) return ok(CASES);
      return httpError();
    });

    const urls = (await sitemap()).map((e) => e.url);

    expect(urls.some((u) => u.endsWith('/products/1'))).toBe(true);
    expect(urls.some((u) => u.endsWith(`/products/${pageSize + 1}`)), '第二页产品不能被静默丢掉').toBe(true);
    expect(urls.some((u) => u.endsWith(`/products/${pageSize + 2}`))).toBe(true);
    expect(requested.some((path) => path.startsWith('/api/products') && path.includes('page=0') && path.includes('size=500'))).toBe(true);
    expect(requested.some((path) => path.startsWith('/api/products') && path.includes('page=1') && path.includes('size=500'))).toBe(true);
  });

  it('没有 slug 的旧系列按中文名收录（URL 编码后）', async () => {
    mockApi();
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls.some((u) => u.endsWith(`/series/${encodeURIComponent('隐藏式拉手')}`))).toBe(true);
  });

  it('系列字典不可达时不抛异常，静态页与产品页照常输出', async () => {
    mockApi({ seriesFails: true });
    const urls = (await sitemap()).map((e) => e.url);

    expect(urls.some((u) => u.endsWith('/products/7')), '一半取数失败不该拖垮另一半').toBe(true);
    expect(urls.some((u) => u.endsWith('/series/one-bar')), '取不到的系列自然不出现').toBe(false);
  });

  it('反证：接口全部不可达时仍返回静态页列表（sitemap 路由不 500）', async () => {
    vi.mocked(fetchApi).mockRejectedValue(new Error('后端没起'));
    const urls = (await sitemap()).map((e) => e.url);

    expect(urls.some((u) => u.endsWith('/products'))).toBe(true);
    expect(urls.some((u) => u.includes('/series/'))).toBe(false);
    expect(urls.some((u) => u.includes('/news/'))).toBe(false);
    expect(urls.some((u) => u.includes('/cases/'))).toBe(false);
  });
});

/**
 * 新闻与案例详情页的收录（OP-09）。
 *
 * 这两个页面在此前**从来没进过 sitemap**，原因不是漏写：那时文章与案例没有独立 URL
 * （只有弹窗），压根没有可收录的地址。公开单条接口落地后才补上。
 *
 * 这里守的是"补上了但补错"的三种形态：路径拼错（产出一批 404 的 URL）、
 * 脏数据（`id: 0`）被收录、以及某一类取数失败把另一类也拖没。
 */
describe('sitemap 收录：新闻与案例详情页（OP-09）', () => {
  beforeEach(() => {
    vi.mocked(fetchApi).mockReset();
  });

  it('新闻与案例详情页都进 sitemap，路径形如 /news/<id> 与 /cases/<id>', async () => {
    mockApi();
    const urls = (await sitemap()).map((e) => e.url);

    expect(urls.some((u) => u.endsWith('/news/11')), '新闻详情页必须被收录').toBe(true);
    expect(urls.some((u) => u.endsWith('/news/12'))).toBe(true);
    expect(urls.some((u) => u.endsWith('/cases/3')), '案例详情页必须被收录').toBe(true);

    // 列表页本身仍在（静态页那一半没被这次改动弄丢）
    expect(urls.some((u) => u.endsWith('/news'))).toBe(true);
    expect(urls.some((u) => u.endsWith('/cases'))).toBe(true);
  });

  it('id 为 0（或非数字）的脏数据不收录 —— 收录它只会交出一条 404', async () => {
    mockApi();
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls.some((u) => u.endsWith('/cases/0'))).toBe(false);
  });

  it('新闻取数失败时案例照常收录（各自独立降级）', async () => {
    mockApi({ newsFails: true });
    const urls = (await sitemap()).map((e) => e.url);

    expect(urls.some((u) => u.includes('/news/')), '取不到的新闻自然不出现').toBe(false);
    expect(urls.some((u) => u.endsWith('/cases/3')), '一半取数失败不该拖垮另一半').toBe(true);
    expect(urls.some((u) => u.endsWith('/products/7')), '产品页也不受影响').toBe(true);
  });

  it('非 2xx 响应（后端在但接口报错）同样只是少几个条目，不抛异常', async () => {
    vi.mocked(fetchApi).mockImplementation(async (path: string) => {
      if (path.startsWith('/api/public/news')) return httpError();
      if (path.startsWith('/api/public/cases')) return httpError();
      if (path.startsWith('/api/products')) return ok(PRODUCTS);
      return ok({ success: true, data: SERIES });
    });
    const urls = (await sitemap()).map((e) => e.url);

    expect(urls.some((u) => u.includes('/news/'))).toBe(false);
    expect(urls.some((u) => u.includes('/cases/'))).toBe(false);
    expect(urls.some((u) => u.endsWith('/products/7'))).toBe(true);
    expect(urls.some((u) => u.endsWith('/series/one-bar'))).toBe(true);
  });
});

const STATIC_PATHS = ['/', '/about', '/products', '/cases', '/news', '/contact', '/download', '/privacy'];

describe('sitemap lastModified 与取数缓存', () => {
  beforeEach(() => {
    vi.mocked(fetchApi).mockReset();
  });

  it('两条产品 lastModified 互不相同，且不会都等于同一次 Date.now()', async () => {
    const before = Date.now();
    mockApi();
    const entries = await sitemap();
    const after = Date.now();

    const product7 = entries.find((entry) => entry.url.endsWith('/products/7'));
    const product8 = entries.find((entry) => entry.url.endsWith('/products/8'));
    expect(product7?.lastModified).toEqual(new Date('2020-01-15T00:00:00.000Z'));
    expect(product8?.lastModified).toEqual(new Date('2021-06-20T12:30:00.000Z'));

    const t7 = new Date(product7?.lastModified ?? 0).getTime();
    const t8 = new Date(product8?.lastModified ?? 0).getTime();
    expect(t7).not.toBe(t8);
    // 旧实现在函数开头 `const lastModified = new Date()`，两条会一起落在这次调用的时间窗里。
    // 拿一个事先记下的 Date.now() 做 === 会因为毫秒差漏掉这条回归。
    expect(t7 >= before && t7 <= after && t8 >= before && t8 <= after).toBe(false);
  });

  it('新闻与案例用接口时间；无法解析的条目、系列页和静态页不打此刻', async () => {
    const before = Date.now();
    mockApi();
    const entries = await sitemap();
    const after = Date.now();
    const at = (suffix: string) => entries.find((entry) => entry.url.endsWith(suffix));

    expect(at('/news/11')?.lastModified).toEqual(new Date('2022-02-02T00:00:00.000Z'));
    expect(at('/news/12')?.lastModified).toEqual(new Date('2023-03-03T00:00:00.000Z'));
    expect(at('/cases/3')?.lastModified).toEqual(new Date('2024-04-04T00:00:00.000Z'));
    expect(at('/cases/4')?.lastModified).toEqual(new Date('2024-05-05T00:00:00.000Z'));
    expect(at('/products/9')?.lastModified).toBeUndefined();
    expect(at('/series/one-bar')?.lastModified).toBeUndefined();

    for (const path of STATIC_PATHS) {
      const entry = entries.find((item) => new URL(item.url).pathname === path);
      expect(entry, path).toBeDefined();
      expect(entry?.lastModified, path).toBeUndefined();
    }

    for (const entry of entries) {
      if (!entry.lastModified) continue;
      const timestamp = new Date(entry.lastModified).getTime();
      expect(timestamp >= before && timestamp <= after, entry.url).toBe(false);
    }
  });

  it('取数带上与路由段相同的小时级 revalidate，且不传 cache: no-store', async () => {
    expect(revalidate).toBe(3600);
    mockApi();
    await sitemap();

    const calls = vi.mocked(fetchApi).mock.calls;
    expect(calls.length).toBeGreaterThan(0);
    for (const [, init] of calls) {
      expect(init).toEqual({ next: { revalidate } });
    }
  });
});
