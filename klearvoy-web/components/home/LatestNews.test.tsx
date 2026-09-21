// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import LatestNews from './LatestNews';

/**
 * 首页「最新动态」区块（OP-25）。
 *
 * 这个区块的两种坏法都**不会报错、也不会让页面看起来坏掉**：
 * <ol>
 *   <li>取数失败时渲染出空壳（"最新动态"标题底下什么都没有）——首页挂着一条空区块，
 *       比没有这个区块更难看，而这正是"拍板：空数据不渲染"要避免的；</li>
 *   <li>条数取错（取全部而不是 3 条）——首页会被新闻撑开，视觉上完全正常。</li>
 * </ol>
 * 所以这里钉住：空数组与取数失败都必须返回 null（区块整体不渲染）、有数据时只出 3 条、
 * 标题是真 h3 且不被覆盖式链接包住（与案例页/新闻页同一套 a11y 口径）。
 *
 * 用真实语言包（不 mock i18n）断言可见文案：服务端渲染走的是 `dictFor()` 而不是
 * react-i18next，用假替身就测不到"语言包 key 真的存在"这件事。
 */

const state = vi.hoisted(() => ({ lang: 'en' }));

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (name === 'language' ? { value: state.lang } : undefined),
  }),
}));

vi.mock('@/lib/server-api', () => ({ fetchApi: vi.fn() }));

vi.mock('next/image', () => ({
  default: (props: Record<string, unknown>) => {
    const { fill, quality, sizes, priority, preload, unoptimized, ...rest } = props;
    void fill; void quality; void sizes; void priority; void preload; void unoptimized;
    // next/image 的测试替身：alt 由被测组件传入。
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- 同上
    return <img {...(rest as React.ImgHTMLAttributes<HTMLImageElement>)} />;
  },
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { fetchApi } from '@/lib/server-api';

function article(id: number) {
  return {
    id,
    category: 'company',
    featured: false,
    sortOrder: id,
    image: null,
    publishedAt: '2026-09-01T00:00:00',
    // 标题/摘要已随 B11 迁到翻译表：区块按 cookie 语言走 pickTranslated 取值。
    // ⚠️ 带 `reviewStatus: 'reviewed'`：取值口径是严格白名单，缺了它这些夹具会被当成不可读。
    translations: {
      zh: { title: `中文标题 ${id}`, summary: `中文摘要 ${id}`, reviewStatus: 'reviewed' },
      en: { title: `English Title ${id}`, summary: `English summary ${id}`, reviewStatus: 'reviewed' },
    },
  };
}

function mockNews(items: unknown[]) {
  vi.mocked(fetchApi).mockResolvedValue({
    ok: true,
    json: async () => ({ success: true, data: items }),
  } as unknown as Response);
}

beforeEach(() => {
  state.lang = 'en';
  vi.mocked(fetchApi).mockReset();
});

afterEach(cleanup);

describe('首页最新动态（OP-25）', () => {
  it('没有已发布新闻时整个区块不渲染（返回 null，不留空壳）', async () => {
    mockNews([]);
    expect(await LatestNews()).toBeNull();
  });

  it('取数失败时也不渲染，且不抛异常', async () => {
    vi.mocked(fetchApi).mockRejectedValue(new Error('服务端取数超时（10s）：/api/public/news'));
    expect(await LatestNews()).toBeNull();
  });

  it('接口返回 success:false 时同样不渲染', async () => {
    vi.mocked(fetchApi).mockResolvedValue({
      ok: true,
      json: async () => ({ success: false, data: null }),
    } as unknown as Response);
    expect(await LatestNews()).toBeNull();
  });

  it('有 5 条时只渲染 3 条（不按日期重排，原样取前 3 —— 后端顺序就是运营排序权）', async () => {
    mockNews([1, 2, 3, 4, 5].map(article));
    render(await LatestNews());

    const headings = screen.getAllByRole('heading', { level: 3 });
    expect(headings).toHaveLength(3);
    // 取的是前 3 条而不是后 3 条
    expect(headings.map((h) => h.textContent)).toEqual([
      'English Title 1',
      'English Title 2',
      'English Title 3',
    ]);
  });

  it('中文访客看到中文标题与中文区块文案', async () => {
    state.lang = 'zh';
    mockNews([article(1)]);
    render(await LatestNews());

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('最新动态');
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('中文标题 1');
    expect(screen.getByText('查看全部动态')).toBeTruthy();
  });

  it('标题是真 h3，且不在覆盖式链接内部（否则读屏读不出标题层级）', async () => {
    mockNews([article(1)]);
    render(await LatestNews());

    const heading = screen.getByRole('heading', { level: 3 });
    expect(heading.closest('a'), 'h3 不能位于 <a> 内').toBeNull();
    // 覆盖式链接必须"空文本 + 有名字"，否则读屏会把它念成整张卡片的全部文字
    const overlay = screen.getAllByRole('link').find((a) => a.getAttribute('aria-label') !== null);
    expect(overlay?.textContent).toBe('');
    expect(overlay?.getAttribute('aria-label')).toBe('English Title 1');
  });

  it('防空转：确认 mock 真的被调用过（否则上面几条断言可能是在测空渲染）', async () => {
    mockNews([article(1)]);
    render(await LatestNews());
    expect(vi.mocked(fetchApi)).toHaveBeenCalledWith('/api/public/news');
  });
});
