// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import CasesClient, { type CaseProject } from './CasesClient';

/**
 * 案例卡片的可访问结构（OP-22）。
 *
 * **断言的是读屏看到的东西，不是像素**：此前卡片是"按钮包住内容"——
 * `<button>` 里放 `<h3>`/`<div>`，渲染与点击都正常，但
 * <ol>
 *   <li>`<h3>` 不再是 `<button>` 的子节点意义上的标题，无障碍树里**标题消失**；</li>
 *   <li>整张卡片变成"一个名字很长的按钮"，标题层级与卡片可点两者都要不到。</li>
 * </ol>
 * 现在改成覆盖式按钮（空内容 + `aria-label` 铺满卡片），所以这里钉住三条：
 * 标题必须是真的 h3、标题不能在按钮内部、整卡按钮必须"空且有名字"。
 *
 * 用 jsdom + mock 掉 i18n 与 next/image、next/link：被测的是 DOM 结构，不需要真实渲染。
 */

const { tMock } = vi.hoisted(() => ({ tMock: vi.fn((key: string) => key) }));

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
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

afterEach(cleanup);

const CASES: CaseProject[] = [
  { id: 1, title: 'Case One', sector: 'office', description: 'A description' },
  { id: 2, title: 'Case Two', sector: 'hotel' },
];

/** 整卡按钮：`aria-haspopup="dialog"` 是它唯一的身份标记（筛选条按钮没有这个属性）。 */
const cardButtons = () =>
  screen.getAllByRole('button').filter((b) => b.getAttribute('aria-haspopup') === 'dialog');

describe('案例卡片：覆盖式按钮（OP-22）', () => {
  it('标题是真正的 h3，且不在按钮内部', () => {
    render(<CasesClient initialCases={CASES} />);

    const headings = screen.getAllByRole('heading', { level: 3 });
    // 防空转：卡片确实渲染出来了，否则下面两条会在空集合上通过。
    expect(headings).toHaveLength(CASES.length);

    for (const heading of headings) {
      expect(heading.closest('button')).toBeNull();
    }
  });

  it('每张卡片一个整卡按钮：内容为空、名字来自 aria-label、铺满卡片', () => {
    render(<CasesClient initialCases={CASES} />);

    const buttons = cardButtons();
    expect(buttons).toHaveLength(CASES.length);

    for (const button of buttons) {
      expect(button.textContent).toBe('');
      expect(button.getAttribute('aria-label')).toBeTruthy();
      expect(button.className).toContain('absolute inset-0');
    }
  });

  it('标题仍出现在卡片里（覆盖式按钮没有把内容挤掉）', () => {
    render(<CasesClient initialCases={CASES} />);
    expect(screen.getByText('Case One')).toBeTruthy();
    expect(screen.getByText('Case Two')).toBeTruthy();
  });
});
