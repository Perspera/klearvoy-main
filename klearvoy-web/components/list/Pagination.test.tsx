// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import Pagination from './Pagination';

/**
 * 三页共用的分页条。
 *
 * 这里钉住的三件事都属于"肉眼看不出来"的坏法：
 * <ol>
 *   <li>**第 1 页不该有"上一页"链接、末页不该有"下一页"链接** —— 它们若仍是链接，
 *       点进去会落到 `?page=0` / `?page=totalPages+1`，后端回一份空列表，用户看到"没有产品"
 *       而不是"没有更多了"；</li>
 *   <li>**只有一页时整条不渲染** —— 留着就是一行什么都不做的控件；</li>
 *   <li>**文案取的是传入的命名空间** —— 三个命名空间的键名相同，写死成 `products.*`
 *       会让新闻页显示"上一页"以外的别处文案（英文站点上就是 products 的措辞）。</li>
 * </ol>
 *
 * 用假 `t`：`k` 原样返回，于是断言能同时看到"用了哪个 key"与"传了什么插值参数"。
 */

const { tMock } = vi.hoisted(() => ({ tMock: vi.fn((k: string) => k) }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: tMock }),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(() => {
  cleanup();
  tMock.mockClear();
});

describe('列表页分页条', () => {
  it('中间页：上一页与下一页都是链接，href 由调用方给', () => {
    render(<Pagination page={2} totalPages={5} namespace="products" hrefFor={(p) => `/products?page=${p}`} />);

    const links = screen.getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/products?page=1', '/products?page=3']);
  });

  it('第 1 页没有"上一页"链接（否则会点进 ?page=0 拿到空列表）', () => {
    render(<Pagination page={1} totalPages={5} namespace="products" hrefFor={(p) => `/products?page=${p}`} />);

    const links = screen.getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/products?page=2']);
    // 占位仍在，版式不塌
    expect(screen.getAllByText('products.prevPage')).toHaveLength(1);
  });

  it('末页没有"下一页"链接', () => {
    render(<Pagination page={5} totalPages={5} namespace="products" hrefFor={(p) => `/products?page=${p}`} />);

    const links = screen.getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/products?page=4']);
    expect(screen.getAllByText('products.nextPage')).toHaveLength(1);
  });

  it('只有一页时整条不渲染', () => {
    const { container } = render(
      <Pagination page={1} totalPages={1} namespace="products" hrefFor={(p) => `/products?page=${p}`} />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('文案跟随 namespace（新闻页不会显示 products 的键）', () => {
    render(<Pagination page={2} totalPages={3} namespace="news" hrefFor={(p) => `/news?page=${p}`} />);

    expect(screen.getByRole('navigation').getAttribute('aria-label')).toBe('news.paginationLabel');
    expect(tMock).toHaveBeenCalledWith('news.pageStatus', { page: 2, total: 3 });
    expect(tMock.mock.calls.every((c) => String(c[0]).startsWith('news.'))).toBe(true);
  });
});
