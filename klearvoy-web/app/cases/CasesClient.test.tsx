// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import CasesClient, { type CaseProject } from './CasesClient';

/**
 * 案例卡片的可访问结构（OP-22）与"整卡指向哪里"（OP-09 前端半边）。
 *
 * **断言的是读屏看到的东西，不是像素**：卡片曾经是"按钮包住内容"——
 * `<button>` 里放 `<h3>`/`<div>`，渲染与点击都正常，但
 * <ol>
 *   <li>`<h3>` 在无障碍树里**不再是标题**；</li>
 *   <li>整张卡片变成"一个名字很长的按钮"，标题层级与卡片可点两者都要不到。</li>
 * </ol>
 * 后来改成覆盖式按钮（空内容 + `aria-label` 铺满卡片），本轮（OP-09）再改成
 * **覆盖式链接**：卡片现在导航到 `/cases/<id>` 详情页，弹窗已删。
 *
 * 所以这里钉住四条：
 * <ol>
 *   <li>标题必须是真的 h3，且**不在按钮或链接内部**；</li>
 *   <li>整卡链接必须"空且有名字"（内容为空、名字来自 `aria-label`、铺满卡片）；</li>
 *   <li>整卡链接的 `href` 必须指向详情页 —— 这条是**最容易静默坏掉**的：写回 `/cases`
 *       页面照样渲染、点击照样有反应，只是原地打转；</li>
 *   <li>它**不再**带 `aria-haspopup`（已经不是弹窗触发器，留着会让读屏播报"有弹出层"）。</li>
 * </ol>
 *
 * 用 jsdom + mock 掉 i18n 与 next/image、next/link：被测的是 DOM 结构，不需要真实渲染。
 */

const { tMock } = vi.hoisted(() => ({ tMock: vi.fn((key: string) => key) }));

// B13 起组件用 `useRouter().refresh()` 做"原地重试"，需要 app router 上下文才不抛
// `invariant expected app router to be mounted`。这里只测 DOM 结构，给个最小替身即可。
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: tMock, i18n: { language: 'en' } }),
}));

vi.mock('next/image', () => ({
  default: (props: Record<string, unknown>) => {
    const { fill, quality, sizes, priority, preload, ...rest } = props;
    void fill; void quality; void sizes; void priority; void preload;
    // 这是 next/image 的测试替身：alt 由被测组件经 props 传入。
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- 同上
    return <img {...(rest as React.ImgHTMLAttributes<HTMLImageElement>)} />;
  },
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children?: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

afterEach(cleanup);

// `createdAt` 是 DB NOT NULL 列，由 `CaseProject` 的必填清单补回（用例不读日期）。
// 标题/描述已随 B11 迁到翻译表：卡片按 lang 走 pickTranslated 取值（用例语言为 en）。
// ⚠️ 带 `reviewStatus: 'reviewed'`：取值口径是严格白名单，缺了它这些夹具会被当成不可读。
const CASES: CaseProject[] = [
  {
    id: 1,
    sector: 'office',
    createdAt: '',
    translations: { en: { title: 'Case One', description: 'A description', reviewStatus: 'reviewed' } },
  },
  { id: 2, sector: 'hotel', createdAt: '', translations: { en: { title: 'Case Two', reviewStatus: 'reviewed' } } },
];

/**
 * 整卡链接：`aria-label` 是它唯一的身份标记（页面上其余链接是 CTA 与筛选按钮，
 * 都带可见文字、没有 `aria-label`）。`tMock` 原样返回 key，所以名字就是
 * `'cases.viewDetailsLabel'`。
 */
/**
 * B13 起 `CasesClient` 是**纯展示组件**：列表已由服务端分页 + 筛选，本组件不再持有状态
 * （筛选与翻页都走 `<Link>` 改 URL）。所以渲染只需给齐服务端会传的那几个 prop。
 */
const renderCases = (cases: CaseProject[] = CASES) =>
  render(
    <CasesClient
      cases={cases}
      totalElements={cases.length}
      totalPages={1}
      page={1}
      activeSector={null}
      sectorOptions={[]}
    />
  );

const cardLinks = () =>
  screen.getAllByRole('link').filter((a) => (a.getAttribute('aria-label') ?? '').startsWith('cases.viewDetailsLabel'));

describe('案例卡片：覆盖式链接（OP-22 + OP-09）', () => {
  it('标题是真正的 h3，且不在按钮或链接内部', () => {
    renderCases();

    const headings = screen.getAllByRole('heading', { level: 3 });
    // 防空转：卡片确实渲染出来了，否则下面两条会在空集合上通过。
    expect(headings).toHaveLength(CASES.length);

    for (const heading of headings) {
      expect(heading.closest('button')).toBeNull();
      // 覆盖式链接是**兄弟节点**（absolute inset-0），不是祖先。
      // 一旦有人改回"链接包住内容"，读屏会把整段文案算进链接名，标题层级随之消失。
      expect(heading.closest('a')).toBeNull();
    }
  });

  it('每张卡片一个整卡链接：内容为空、名字来自 aria-label、铺满卡片', () => {
    renderCases();

    const links = cardLinks();
    expect(links).toHaveLength(CASES.length);

    for (const link of links) {
      expect(link.textContent).toBe('');
      expect(link.getAttribute('aria-label')).toBeTruthy();
      expect(link.className).toContain('absolute inset-0');
    }
  });

  it('整卡链接指向 /cases/<id> 详情页，且不再声明 aria-haspopup', () => {
    renderCases();

    const hrefs = cardLinks().map((a) => a.getAttribute('href'));
    // 顺序与 CASES 一致，所以直接按位置比对（比对函数 caseDetailPath 自己的形状
    // 由 lib/cases.test.ts 守；这里用字面量才能抓到"改了函数但没改卡片"）。
    expect(hrefs).toEqual(['/cases/1', '/cases/2']);

    for (const link of cardLinks()) {
      // 弹窗已删。留着 aria-haspopup 会让读屏预告一个不存在的弹出层。
      expect(link.getAttribute('aria-haspopup')).toBeNull();
    }
  });

  it('标题仍出现在卡片里（覆盖式链接没有把内容挤掉）', () => {
    renderCases();
    expect(screen.getByText('Case One')).toBeTruthy();
    expect(screen.getByText('Case Two')).toBeTruthy();
  });
});
