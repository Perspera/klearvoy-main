// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import ProductShowcase, { showcaseLeadIndex } from './ProductShowcase';
import type { HomeShowcaseGroup } from '@/lib/catalog';

const { tMock } = vi.hoisted(() => ({
  tMock: vi.fn((key: string) => key),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: tMock, i18n: { language: 'zh' } }),
}));

vi.mock('next/image', () => ({
  default: (props: Record<string, unknown>) => {
    const { fill, unoptimized, quality, sizes, ...rest } = props;
    void fill;
    void unoptimized;
    void quality;
    void sizes;
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- 测试替身
    return <img {...(rest as React.ImgHTMLAttributes<HTMLImageElement>)} />;
  },
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

vi.mock('framer-motion', () => ({
  useReducedMotion: () => true,
  motion: {
    div: ({ children, ...rest }: React.HTMLAttributes<HTMLDivElement> & Record<string, unknown>) => {
      const { initial, animate, transition, whileInView, viewport, ...dom } = rest;
      void initial;
      void animate;
      void transition;
      void whileInView;
      void viewport;
      return <div {...dom}>{children}</div>;
    },
  },
}));

const group = (key: string, count: number, name: string): HomeShowcaseGroup => ({
  kind: 'category',
  key,
  href: `/products?category=${key}`,
  translations: {
    zh: { name, reviewStatus: 'reviewed' },
    en: { name, reviewStatus: 'reviewed' },
  },
  count,
  image: `/${key}.png`,
});

describe('showcaseLeadIndex', () => {
  it('款数最多者为主磁贴，并列时留更靠前的一组', () => {
    expect(showcaseLeadIndex([])).toBe(-1);
    expect(showcaseLeadIndex([0, 0])).toBe(-1);
    expect(showcaseLeadIndex([12, 115, 8])).toBe(1);
    expect(showcaseLeadIndex([115, 115, 4])).toBe(0);
  });
});

describe('ProductShowcase 非对称磁贴', () => {
  afterEach(() => cleanup());

  it('拉手款数最多时做主磁贴，其余保持原顺序', () => {
    render(
      <ProductShowcase
        groups={[
          group('HINGE', 40, '铰链'),
          group('HANDLE', 115, '拉手'),
          group('SLIDE', 22, '滑轨'),
        ]}
      />,
    );

    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(6);
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/products?category=HANDLE',
      '/products?category=HINGE',
      '/products?category=SLIDE',
      '/products',
      '/products',
      '/products',
    ]);
    expect(links[0]?.parentElement?.className).toContain('lg:col-span-2');
    expect(links[0]?.parentElement?.className).toContain('lg:row-span-2');
    expect(links[1]?.parentElement?.className).not.toContain('lg:col-span-2');
    expect(screen.getByRole('heading', { level: 3, name: '拉手' })).toBeTruthy();
    const lead = links[0] as HTMLElement;
    expect(lead.className).toContain('showcase-lead');
    expect(lead.className).not.toMatch(/scale-/);
    const leadImage = screen.getByRole('img', { name: '拉手' });
    expect(leadImage.className).toContain('object-contain');
    expect(leadImage.className).not.toMatch(/scale-/);
  });

  it('没有实数时静态回退把拉手放在主位', () => {
    render(<ProductShowcase groups={[]} />);

    const headings = screen.getAllByRole('heading', { level: 3 }).map((node) => node.textContent);
    expect(headings[0]).toBe('productCategories.handle.title');
    expect(headings).toEqual([
      'productCategories.handle.title',
      'productCategories.wardrobe.title',
      'productCategories.board.title',
      'productCategories.engineering.title',
      'productCategories.hinge.title',
      'productCategories.slide.title',
    ]);
    expect(headings).toHaveLength(6);
  });
});
