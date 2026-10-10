// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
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
 *
 * 文件末尾另有"更多筛选"折叠开关的守卫（折叠默认态、徽标计数、aria-controls 接线）。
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

/**
 * `push` 提到模块作用域（`vi.hoisted`）：搜索是"真实导航改写 URL"，要断言它收到了目标地址，
 * 就必须在测试里拿到**同一个** spy——写在工厂函数里的话，每次调用都是新的 `vi.fn()`，断言不到。
 */
const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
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

/**
 * "更多筛选"折叠开关的**默认态与接线守卫**。
 *
 * 为什么值得一个测试：折叠状态与 URL 是两套状态，写错了不报错——面板收着而徽标显示
 * "有 2 个筛选"、或筛选已清空而空面板一直敞着，页面照样渲染、照样能点。这里钉死三条口径：
 * - 没有次要筛选时默认**收起**（首屏不铺开 6 个维度）；
 * - URL 里带着次要筛选时默认**展开**（用户要一眼看到上下文）；
 * - 徽标把尺寸区间两端算**一个**条件，且开关的 `aria-controls` 与面板 id 必须对得上。
 */
describe('ProductsClient 折叠次要筛选', () => {
  afterEach(() => cleanup());

  /**
   * 折叠开关按钮：用 `aria-controls` 定位——找不到就直接红，
   * 顺带把"按钮 → 面板"这条接线本身变成断言（此前完全没有，读屏无法知道按钮控制谁）。
   */
  function moreFiltersToggle(container: HTMLElement): HTMLButtonElement {
    const button = container.querySelector<HTMLButtonElement>('button[aria-controls="products-more-filters"]');
    if (!button) throw new Error('未找到"更多筛选"开关：按钮的 aria-controls 与面板 id 接线断了');
    return button;
  }

  it('没有次要筛选时默认收起：面板不渲染，aria-expanded=false', () => {
    const { container } = render(<ProductsClient {...base} page={1} />);

    expect(moreFiltersToggle(container).getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('#products-more-filters')).toBeNull();
  });

  it('URL 带次要筛选时默认展开，且面板 id 与按钮 aria-controls 一致', () => {
    const { container } = render(<ProductsClient {...base} page={1} activeMaterial={['m1']} />);

    expect(moreFiltersToggle(container).getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('#products-more-filters')).not.toBeNull();
  });

  it('徽标计数：各维度累加，尺寸区间两端只算一个条件', () => {
    const { container } = render(
      <ProductsClient
        {...base}
        page={1}
        activeMaterial={['m1', 'm2']}
        activeFinish={['f1']}
        activeSizeMin={100}
        activeSizeMax={200}
      />,
    );

    // 2（材质）+ 1（表面处理）+ 1（尺寸区间，而不是 2）—— t 被 mock 成原样回显 key。
    expect(moreFiltersToggle(container).textContent).toBe('products.moreFilters4');
  });

  it('没有次要筛选时不渲染徽标（不显示一个 0）', () => {
    const { container } = render(<ProductsClient {...base} page={1} />);

    expect(moreFiltersToggle(container).textContent).toBe('products.moreFilters');
  });

  it('点击开关：收→展→收，面板与 aria-expanded 始终同步', () => {
    const { container } = render(<ProductsClient {...base} page={1} />);
    const button = moreFiltersToggle(container);

    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('#products-more-filters')).not.toBeNull();

    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('#products-more-filters')).toBeNull();
  });
});

/**
 * 产品页搜索入口的**存在性守卫**。
 *
 * 为什么值得一个测试：4c59625（"新增折叠式更多筛选"那个提交）把整块搜索表单删掉了，只留下
 * `submitSearch` 这个再没人调用的函数，以及 10 个语言包里已无人引用的 `searchLabel` /
 * `searchPlaceholder` / `searchSubmit`——页面照常渲染、构建照常通过、i18n 键照样"全语言齐全"，
 * **没有任何门禁会红**。当时唯一能发现的方式就是打开页面看一眼，或者像这里一样断言"搜索框必须在"。
 */
describe('ProductsClient 搜索入口', () => {
  afterEach(() => {
    cleanup();
    pushMock.mockClear();
  });

  it('产品列表为空（含搜不到结果）时搜索框仍在，而"显示 X/Y 款 + 排序"收起', () => {
    const { container } = render(<ProductsClient {...base} page={1} search="sofa" />);

    // 搜索必须还在：搜不到结果时用户正是要靠它改词，藏起来就只能改地址栏。
    expect(container.querySelector('form[role="search"]')).not.toBeNull();
    const input = container.querySelector<HTMLInputElement>('input[name="search"]');
    expect(input?.id).toBe('products-search');
    // 输入框用 key + defaultValue 跟随 URL（非受控），当前搜索词应回填进去。
    expect(input?.defaultValue).toBe('sofa');
    // 空列表时"显示 X/Y 款"与排序没有意义，仍不渲染。
    expect(container.querySelector('#products-sort')).toBeNull();
  });

  it('提交搜索走真实导航：push 收到 trim 后的 search 参数', () => {
    const { container } = render(<ProductsClient {...base} page={1} />);
    const form = container.querySelector('form[role="search"]');
    const input = container.querySelector<HTMLInputElement>('input[name="search"]');
    if (!form || !input) throw new Error('未找到搜索表单或输入框');

    fireEvent.change(input, { target: { value: '  sofa  ' } });
    fireEvent.submit(form);

    expect(pushMock).toHaveBeenCalledTimes(1);
    // 前后空格要 trim 掉：否则 URL 里留 %20，服务端的 LIKE 查询也会带上空格。
    expect(String(pushMock.mock.calls[0]?.[0])).toContain('search=sofa');
  });
});
