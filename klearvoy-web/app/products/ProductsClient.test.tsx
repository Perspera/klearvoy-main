// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import ProductsClient from './ProductsClient';
import { PRODUCT_SEARCH_MAX_LENGTH } from '@/lib/product-search-limit';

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
 * `refresh` 同理：取数失败时的重试按钮调的是它（重跑服务端组件，不整页重载、不丢筛选）。
 */
const { pushMock, refreshMock } = vi.hoisted(() => ({ pushMock: vi.fn(), refreshMock: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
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
 * 取数失败的恢复路径。
 *
 * 为什么值得一个测试：`/products` 此前**没有重试入口**——错误态只给一条"联系我们"，
 * 后端抖一下用户就再也回不到产品列表（新闻页/案例页都有重试，只有转化入口页没有）。
 * 而"按钮在、点了没反应"是这类补丁最常见的坏法（写成 `<a href>`、或调了 `router.push('/products')`
 * 丢掉当前筛选），页面照样能点、照样不报错。所以这里钉住两件事：
 * 按钮真的调 `router.refresh()`（重跑服务端组件、保留 URL 上的筛选），且错误态**不再**把
 * "联系我们"当唯一出口。
 */
describe('ProductsClient 取数失败的重试', () => {
  afterEach(() => {
    cleanup();
    refreshMock.mockClear();
  });

  it('错误态有重试按钮，点击走 router.refresh()（不整页重载、不丢筛选）', () => {
    render(<ProductsClient {...base} page={1} fetchError="服务端取数超时" activeCategory="hinges" />);

    const retry = screen.getByRole('button', { name: 'products.retry' });
    fireEvent.click(retry);

    expect(refreshMock).toHaveBeenCalledTimes(1);
    // 重试**不**改 URL：筛选状态留在原地，refresh 重跑服务端组件时会照旧带上。
    expect(pushMock).not.toHaveBeenCalled();
  });

  it('没有 fetchError 时不出现重试按钮（否则空态也会给一个点了没用的按钮）', () => {
    render(<ProductsClient {...base} page={1} />);

    expect(screen.queryByRole('button', { name: 'products.retry' })).toBeNull();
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
    expect(input?.parentElement?.className).toContain('sm:w-80');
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

  it('输入框封顶 200；超长按原文导航，不截断', () => {
    const { container } = render(<ProductsClient {...base} page={1} />);
    const form = container.querySelector('form[role="search"]');
    const input = container.querySelector<HTMLInputElement>('input[name="search"]');
    if (!form || !input) throw new Error('未找到搜索表单或输入框');

    expect(input.maxLength).toBe(PRODUCT_SEARCH_MAX_LENGTH);
    const raw = ` ${'k'.repeat(PRODUCT_SEARCH_MAX_LENGTH)}`;
    fireEvent.change(input, { target: { value: raw } });
    fireEvent.submit(form);

    expect(pushMock).toHaveBeenCalledTimes(1);
    const href = String(pushMock.mock.calls[0]?.[0]);
    expect(new URL(href, 'http://local').searchParams.get('search')).toBe(raw);
  });

  it('搜索超长时沿用取数失败的错误态，文案说明上限', () => {
    const keyword = 'k'.repeat(PRODUCT_SEARCH_MAX_LENGTH + 1);
    const { container } = render(<ProductsClient {...base} page={1} search={keyword} searchTooLong />);

    expect(screen.getByRole('heading', { name: 'products.searchTooLong' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'products.retry' })).toBeTruthy();
    expect(screen.queryByText('products.loadError')).toBeNull();
    expect(screen.queryByText('products.noResultsTitle')).toBeNull();
    expect(container.querySelector<HTMLInputElement>('input[name="search"]')?.defaultValue).toBe(keyword);
  });
});

/**
 * 尺寸区间：两个数字框要有可访问名；两端都有值且下限大于上限时不改 URL。
 *
 * 为什么值得一个测试：placeholder 不是可访问名，外层 form 的 aria-label 也不会落到输入框上。
 * 颠倒的区间查出来一定是空列表，若仍 `push` 进 URL，页面只剩"没有匹配的产品"，看不出是填反了。
 * 这里钉死三件事：不导航、不对调用户刚填的两个数、表单下方出现说明。
 */
describe('ProductsClient 尺寸区间', () => {
  afterEach(() => {
    cleanup();
    pushMock.mockClear();
  });

  /** 次要筛选默认收着，尺寸表单在面板里。 */
  function sizeForm(container: HTMLElement): HTMLFormElement {
    const toggle = container.querySelector<HTMLButtonElement>('button[aria-controls="products-more-filters"]');
    if (!toggle) throw new Error('未找到"更多筛选"开关');
    if (toggle.getAttribute('aria-expanded') !== 'true') fireEvent.click(toggle);
    const form = container.querySelector<HTMLFormElement>('form[aria-label="products.sizeRangeLabel"]');
    if (!form) throw new Error('未找到尺寸区间表单');
    return form;
  }

  function ends(form: HTMLFormElement) {
    const min = form.querySelector<HTMLInputElement>('input[name="sizeMin"]');
    const max = form.querySelector<HTMLInputElement>('input[name="sizeMax"]');
    if (!min || !max) throw new Error('未找到尺寸端点');
    return { min, max };
  }

  it('两个数字框各有可访问名，不只靠 placeholder', () => {
    const { container } = render(<ProductsClient {...base} page={1} />);
    const { min, max } = ends(sizeForm(container));

    expect(min.getAttribute('aria-label')).toBe('products.sizeMinLabel');
    expect(max.getAttribute('aria-label')).toBe('products.sizeMaxLabel');
    expect(min.getAttribute('placeholder')).toBe('products.sizeMinPlaceholder');
    expect(max.getAttribute('placeholder')).toBe('products.sizeMaxPlaceholder');
  });

  it('min 大于 max 时不改 URL、不对调两个数，表单下给出说明；改对后才导航', () => {
    const { container } = render(<ProductsClient {...base} page={1} activeCategory="HANDLE" />);
    const form = sizeForm(container);
    const { min, max } = ends(form);

    fireEvent.change(min, { target: { value: '500' } });
    fireEvent.change(max, { target: { value: '100' } });
    fireEvent.submit(form);

    expect(pushMock).not.toHaveBeenCalled();
    expect(min.value).toBe('500');
    expect(max.value).toBe('100');
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('products.sizeRangeOrder');
    expect(alert.id).toBe('products-size-range-error');
    expect(form.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(min.getAttribute('aria-invalid')).toBe('true');
    expect(max.getAttribute('aria-invalid')).toBe('true');
    expect(min.getAttribute('aria-describedby')).toBe(alert.id);
    expect(max.getAttribute('aria-describedby')).toBe(alert.id);

    fireEvent.change(max, { target: { value: '500' } });
    fireEvent.submit(form);

    expect(pushMock).toHaveBeenCalledTimes(1);
    expect(String(pushMock.mock.calls[0]?.[0])).toBe('/products?category=HANDLE&sizeMin=500&sizeMax=500');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(min.hasAttribute('aria-invalid')).toBe(false);
  });

  it('URL 两端颠倒时首屏就显示说明，输入框保留用户填的两端', () => {
    const { container } = render(
      <ProductsClient {...base} page={1} activeSizeMin={200} activeSizeMax={10} />
    );
    const form = container.querySelector<HTMLFormElement>('form[aria-label="products.sizeRangeLabel"]');
    if (!form) throw new Error('未找到尺寸区间表单');
    const { min, max } = ends(form);

    expect(min.value).toBe('200');
    expect(max.value).toBe('10');
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('products.sizeRangeOrder');
    expect(alert.id).toBe('products-size-range-error');
    expect(min.getAttribute('aria-invalid')).toBe('true');
    expect(max.getAttribute('aria-invalid')).toBe('true');
    expect(min.getAttribute('aria-describedby')).toBe(alert.id);
    expect(max.getAttribute('aria-describedby')).toBe(alert.id);
  });

  it('两端相等或只填一端时首屏不显示颠倒说明', () => {
    const equal = render(<ProductsClient {...base} page={1} activeSizeMin={100} activeSizeMax={100} />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(ends(sizeForm(equal.container)).min.value).toBe('100');
    expect(ends(sizeForm(equal.container)).max.value).toBe('100');
    equal.unmount();

    const oneEnd = render(<ProductsClient {...base} page={1} activeSizeMin={100} />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(ends(sizeForm(oneEnd.container)).min.value).toBe('100');
    expect(ends(sizeForm(oneEnd.container)).max.value).toBe('');
  });

  it('只填一端仍更新 URL，不把缺的那端当成 0', () => {
    const { container } = render(<ProductsClient {...base} page={1} />);
    const form = sizeForm(container);
    const { min } = ends(form);

    fireEvent.change(min, { target: { value: '100' } });
    fireEvent.submit(form);

    expect(pushMock).toHaveBeenCalledTimes(1);
    expect(String(pushMock.mock.calls[0]?.[0])).toBe('/products?sizeMin=100');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
