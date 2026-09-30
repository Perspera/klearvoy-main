// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import ProductsClient from './ProductsClient';

/**
 * 产品列表页分页的**页码口径守卫**（Task C）。
 *
 * 为什么值得一个测试：页码 0 起 / 1 起是"错了也不报错"的典型——多算或少算一页，
 * 页面照样渲染、链接照样能点，只是**翻页会跳一段**或**第一页就出现「上一页」**。
 * 本轮就真踩到过一次：`productsFilterPath` 已改成 1 起，而 `ProductsClient` 里
 * `page > 0` / `page + 1` 没跟着改，于是"第 1 页也显示可点的上一页"。
 *
 * 所以这里**直接断言分页条里链接的 href**（而不是渲染出来的像素），把三条口径钉死：
 * - 第 1 页省略 `?page=`（裸 `/products`）；
 * - 上一页 = `page - 1`、下一页 = `page + 1`；
 * - 首/末页对应方向渲染成不可点的 `<span>`（不是链接）。
 *
 * 用 jsdom：断言的是 href 与文案，不需要真实布局与样式。
 */

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    // 把插值也带上，便于断言 pageStatus 收到的 page/total 是 1 起、且未额外 +1。
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key}:${String(opts.page)}/${String(opts.total)}` : key,
    i18n: { language: 'en' },
  }),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={typeof href === 'string' ? href : String(href)} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('next/image', () => ({
  // next/image 的测试替身（写法同 ProductCard.test.tsx）：断言不涉及图片加载，用原生 <img> 即可。
  // eslint-disable-next-line @next/next/no-img-element -- 测试替身，非生产代码
  default: () => <img alt="" />,
}));

/** `motion.div` 换成普通 `<div>`：分页与 motion 无关，去掉 whileInView 依赖（jsdom 无 IntersectionObserver）。 */
vi.mock('framer-motion', () => ({
  motion: {
    div: ({
      children,
      initial,
      whileInView,
      viewport,
      transition,
      ...rest
    }: {
      children?: React.ReactNode;
      initial?: unknown;
      whileInView?: unknown;
      viewport?: unknown;
      transition?: unknown;
    } & React.HTMLAttributes<HTMLDivElement>) => {
      void initial;
      void whileInView;
      void viewport;
      void transition;
      return <div {...rest}>{children}</div>;
    },
  },
}));

/** 分页之外的最小 props：空产品列表（不触发 ProductCard）、无筛选、无字典选项。 */
const base = {
  products: [],
  totalElements: 0,
  totalPages: 3,
  search: '',
  activeCategory: null,
  activeStyle: null,
  activeSeries: null,
  activeMaterial: [],
  activeFinish: [],
  activeInstall: [],
  activeSizeMin: null,
  activeSizeMax: null,
  sort: 'newest',
  categoryOptions: [],
  styleOptions: [],
  seriesOptions: [],
  materialOptions: [],
  finishOptions: [],
  installOptions: [],
};

/** 只取分页条（`<nav aria-label=…>`）里的链接 href，避免混入 CTA / 空态里的链接。 */
function paginationHrefs(container: HTMLElement): (string | null)[] {
  const nav = container.querySelector('nav[aria-label="products.paginationLabel"]');
  if (!nav) return [];
  return Array.from(nav.querySelectorAll('a[href]')).map((a) => a.getAttribute('href'));
}

describe('ProductsClient 分页（1 起页码）', () => {
  afterEach(() => cleanup());

  it('第 1 页：无「上一页」链接；「下一页」指向 ?page=2', () => {
    const { container } = render(<ProductsClient {...base} page={1} />);

    // 只有一个链接 = 上一页被渲染成不可点的 span（而非链接）。
    expect(paginationHrefs(container)).toEqual(['/products?page=2']);
    // pageStatus 收到的是 page=1（若组件再 +1 会变成 2，这条就会红）。
    expect(screen.getByText('products.pageStatus:1/3')).toBeDefined();
  });

  it('第 2 页：上一页回到裸 /products（第 1 页省略参数）；下一页 → ?page=3', () => {
    const { container } = render(<ProductsClient {...base} page={2} />);

    expect(paginationHrefs(container)).toEqual(['/products', '/products?page=3']);
    expect(screen.getByText('products.pageStatus:2/3')).toBeDefined();
  });

  it('末页：无「下一页」链接；「上一页」→ ?page=2', () => {
    const { container } = render(<ProductsClient {...base} page={3} />);

    expect(paginationHrefs(container)).toEqual(['/products?page=2']);
    expect(screen.getByText('products.pageStatus:3/3')).toBeDefined();
  });

  it('只有 1 页时不渲染分页（不给键盘用户多两个停靠点）', () => {
    const { container } = render(<ProductsClient {...base} totalPages={1} page={1} />);

    expect(container.querySelector('nav[aria-label="products.paginationLabel"]')).toBeNull();
  });
});
