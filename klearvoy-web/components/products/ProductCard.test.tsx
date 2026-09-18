// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import ProductCard from './ProductCard';
import type { ProductResponse } from '@/lib/api';

/**
 * 产品卡片的两处版式约束。
 *
 * 这两条都是"在无数据/单卡情况下看不出来、只有在栅格里并排才暴露"的问题：
 * <ol>
 *   <li>**CTA 底部对齐**（E6）：栅格里同一行的卡片等高，描述长短不同时，
 *       若文本列用 `justify-center`，CTA 就会跟着内容高低不齐。改成 `mt-auto` 后
 *       一行卡片的 CTA 落在同一条线上。</li>
 *   <li>**系列徽章档位**（E4/E5）：徽章走 `rounded-full` + 中性 zinc，
 *       不再是六彩 pastel。</li>
 * </ol>
 *
 * 用 jsdom：断言的是 className 与 DOM 结构，不需要真实渲染与样式。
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
});
