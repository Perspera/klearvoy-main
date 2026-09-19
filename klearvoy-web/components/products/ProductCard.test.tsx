// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ProductCard from './ProductCard';
import type { ProductResponse } from '@/lib/api';

/**
 * 产品卡片的版式约束 + 焦点流。
 *
 * 版式那两条都是"在无数据/单卡情况下看不出来、只有在栅格里并排才暴露"的问题：
 * <ol>
 *   <li>**CTA 底部对齐**（E6）：栅格里同一行的卡片等高，描述长短不同时，
 *       若文本列用 `justify-center`，CTA 就会跟着内容高低不齐。改成 `mt-auto` 后
 *       一行卡片的 CTA 落在同一条线上。</li>
 *   <li>**系列徽章档位**（E4/E5）：徽章走 `rounded-full` + 中性 zinc，
 *       不再是六彩 pastel。</li>
 * </ol>
 *
 * 焦点流那组（D3，OP-56 遗留）锁的是 stretched-link 这套结构**唯一不会自己暴露的失败模式**：
 * 它的正确性全在"有几个东西能被 Tab 到、顺序是什么"上，而这在视觉上完全看不出来——
 * 多一个可聚焦元素（例如有人把标题又改回 `<Link>`、或把视觉上的"查看详情"换成真 `<button>`）
 * 会让读屏与键盘用户在同一张卡上多停一次，页面照样"看起来没问题"。
 *
 * 用 jsdom：断言的是 className、ARIA 与焦点归属，不需要真实渲染与样式。
 */

const { tMock } = vi.hoisted(() => ({ tMock: vi.fn((k: string) => k) }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: tMock }),
}));

vi.mock('next/image', () => ({
  default: (props: Record<string, unknown>) => {
    const { fill, unoptimized, quality, sizes, ...rest } = props;
    void fill; void unoptimized; void quality; void sizes;
    // 这是 next/image 的测试替身：alt 由被测组件经 props 传入，不在这一行写死。
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- 同上
    return <img {...(rest as React.ImgHTMLAttributes<HTMLImageElement>)} />;
  },
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

const product = (over: Partial<ProductResponse> = {}): ProductResponse => ({
  id: 1,
  companyCode: 'KV',
  nameCn: '阻尼铰链',
  nameEn: 'Soft-close Hinge',
  installationMethod: 'screw',
  installationMethodName: 'screw',
  material: 'steel',
  materialName: 'steel',
  seriesId: 7,
  seriesName: 'KV-700',
  seriesNameEn: null,
  seriesSlug: null,
  subtype: '',
  imagePath: '/assets/images/products/hinge.jpg',
  images: [],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  ...over,
});

describe('ProductCard', () => {
  afterEach(() => cleanup());

  it('CTA 行底部对齐：mt-auto 挂在 CTA 行上，文本列不再 justify-center', () => {
    render(<ProductCard product={product()} lang="en" />);

    const ctaRow = screen.getByText('products.viewDetails').parentElement as HTMLElement;
    expect(ctaRow.className).toContain('mt-auto');

    const textColumn = ctaRow.parentElement as HTMLElement;
    expect(textColumn.className).toContain('flex-col');
    // justify-center 与 mt-auto 同时存在时，auto margin 会先吸走全部剩余空间、
    // 让 justify-* 失效——留着只会让人误以为是它在生效。
    expect(textColumn.className).not.toContain('justify-center');
  });

  it('系列徽章走单色 zinc + rounded-full，不再是 pastel', () => {
    render(<ProductCard product={product()} lang="en" />);

    const badge = screen.getByText('KV-700');
    expect(badge.className).toContain('rounded-full');
    expect(badge.className).toContain('bg-zinc-100');
    expect(badge.className).not.toMatch(/blue|amber|emerald|violet|rose|cyan/);
  });

  it('"定制"按钮压在整卡链接之上（z-10），否则会被 stretched link 盖住点不到', () => {
    const onCustomize = vi.fn();
    render(<ProductCard product={product()} lang="en" onCustomize={onCustomize} />);

    const btn = screen.getByRole('button', { name: /products.customize/ });
    expect(btn.className).toContain('z-10');
    // 主 CTA 档位：焦点环与 44px 命中区由 .btn-primary 提供
    expect(btn.className).toContain('btn-primary');
  });

  it('缺图时不渲染破图，走兜底图标', () => {
    render(<ProductCard product={product({ imagePath: '', images: [] })} lang="en" />);

    expect(screen.queryByRole('img')).toBeNull();
  });

  /**
   * 焦点流（D3，OP-56 遗留）。
   *
   * stretched-link 的契约是"一个目标只有一个焦点"：整卡 1 个链接 + 1 个按钮 = 2 个 Tab 停靠点。
   * 这里不用"数 className"的方式验，而是**真的按 Tab 键走一遍**——数元素只能证明形状，
   * 走一遍才能证明它确实是键盘路径（例如某个元素带 `tabindex="-1"` 时两者会不一致）。
   */
  describe('焦点流：一个目标只有一个焦点', () => {
    /** 卡片内所有"键盘能停到"的元素（不含显式 `tabindex="-1"` 的）。 */
    const tabbableIn = (root: HTMLElement) =>
      Array.from(
        root.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      );

    it('整卡恰好 2 个 Tab 停靠点：定制按钮 → 整卡链接，之后离开卡片', async () => {
      const user = userEvent.setup();
      const { container } = render(
        <ProductCard product={product()} lang="en" onCustomize={vi.fn()} />,
      );
      const article = container.querySelector('article') as HTMLElement;

      const button = screen.getByRole('button', { name: /products.customize/ });
      const link = screen.getByRole('link');

      expect(tabbableIn(article)).toHaveLength(2);

      // DOM 顺序：stretched link 是 article 的最后一个子元素，故按钮先于链接被 Tab 到。
      await user.tab();
      expect(document.activeElement).toBe(button);
      await user.tab();
      expect(document.activeElement).toBe(link);
      // 第三步必须已经离开这张卡——否则说明卡里还有第三个停靠点。
      await user.tab();
      expect(article.contains(document.activeElement)).toBe(false);
    });

    it('视觉上的"查看详情"不参与 Tab（它是 aria-hidden 的 span，不是按钮）', () => {
      const { container } = render(<ProductCard product={product()} lang="en" onCustomize={vi.fn()} />);
      const visualCta = screen.getByText('products.viewDetails');

      expect(visualCta.tagName).toBe('SPAN');
      expect(visualCta.getAttribute('aria-hidden')).toBe('true');
      // 不是 <a>/<button> 才不会被算进 Tab 序列——上面的"恰好 2 个停靠点"依赖这一点。
      expect(visualCta.closest('a, button')).toBeNull();
      expect(tabbableIn(container.querySelector('article') as HTMLElement)).not.toContain(visualCta);
    });

    it('标题不再是链接（否则同一目标会有两个焦点）', () => {
      render(<ProductCard product={product()} lang="en" onCustomize={vi.fn()} />);

      const heading = screen.getByRole('heading', { level: 3 });
      expect(heading.closest('a')).toBeNull();
      // 整卡只有 1 个链接：`getByRole` 在多链接时会抛错，这条同时也是防回归的断言。
      expect(screen.getAllByRole('link')).toHaveLength(1);
    });

    it('链接的可访问名来自 aria-label（不把整卡文案算进去）', () => {
      render(<ProductCard product={product()} lang="en" onCustomize={vi.fn()} />);

      const link = screen.getByRole('link');
      // 未装 jest-dom，故直接对 aria-label 取值断言——它就是该链接唯一的可访问名来源
      // （链接内没有文本内容，只有铺满卡片的空盒）。名字按 `lang` 取英文名。
      expect(link.getAttribute('aria-label')).toBe('products.viewDetails — Soft-close Hinge');
      expect(link.textContent).toBe('');
      // 卡片正文不该混进可访问名——若混进来，读屏会把整段描述念一遍。
      expect(link.getAttribute('aria-label')).not.toMatch(/defaultDescription|steel/);
    });

    it('不传 onCustomize 时只剩 1 个停靠点（链接），不会留一个不可达的按钮位', async () => {
      const user = userEvent.setup();
      const { container } = render(<ProductCard product={product()} lang="en" />);
      const article = container.querySelector('article') as HTMLElement;

      expect(screen.queryByRole('button')).toBeNull();
      expect(tabbableIn(article)).toHaveLength(1);

      await user.tab();
      expect(document.activeElement).toBe(screen.getByRole('link'));
    });
  });
});
