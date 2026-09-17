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
import sitemap from '@/app/sitemap';

function ok(payload: unknown): Response {
  return { ok: true, json: async () => payload } as unknown as Response;
}

function httpError(): Response {
  return { ok: false, json: async () => ({}) } as unknown as Response;
}

/** 系列字典：一个有 slug、一个没有（V2 迁移前的旧数据）。 */
const SERIES = [
  { id: 1, name: '1条形', nameEn: '1-Bar Handle Series', slug: 'one-bar' },
  { id: 3, name: '隐藏式拉手', nameEn: null, slug: null },
];

const PRODUCTS = { success: true, data: { content: [{ id: 7 }, { id: 8 }], totalElements: 2 } };

function mockApi({ seriesFails = false }: { seriesFails?: boolean } = {}) {
  vi.mocked(fetchApi).mockImplementation(async (path: string) => {
    if (path.startsWith('/api/products')) return ok(PRODUCTS);
    if (path.startsWith('/api/series')) {
      if (seriesFails) throw new Error('服务端取数超时（10s）：/api/series');
      return ok({ success: true, data: SERIES });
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
  });
});
