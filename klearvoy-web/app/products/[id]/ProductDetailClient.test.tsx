// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import ProductDetailClient from './ProductDetailClient';
import type { ProductResponse } from '@/lib/api';
import en from '@/i18n/locales/en';
import zh from '@/i18n/locales/zh';

/**
 * 产品详情页的「咨询此系列」入口（OP-26）。
 *
 * 断言的是**链接真的能用**，而不只是"页面上多了个按钮"：
 * <ol>
 *   <li>必须显式带 `?type=project`。联系页的预填解析（`lib/contact-prefill.ts`）此前靠嗅探
 *       预填文案的语言判类型，除中英文外 9 种语言静默失效——这条链路最容易在"抄旧写法"时退回。</li>
 *   <li>正文里要同时有**访客语言的系列显示名**（销售看人话）与 **slug**（语言无关，能唯一定位型号）。</li>
 * </ol>
 *
 * `t` 用真实的 en 语言包 + 插值实现，而不是"返回 key 的假替身"——否则 `{{series}}`/`{{slug}}`
 * 永远不会被替换，断言只能退化成"字符串里有个占位符"，等于没测。
 */

const { tMock, i18nMock } = vi.hoisted(() => ({
  tMock: vi.fn(),
  i18nMock: { language: 'en' },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: tMock, i18n: i18nMock }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

vi.mock('next/image', () => ({
  default: (props: Record<string, unknown>) => {
    const { fill, quality, sizes, preload, priority, unoptimized, ...rest } = props;
    void fill; void quality; void sizes; void preload; void priority; void unoptimized;
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- next/image 的测试替身
    return <img {...(rest as React.ImgHTMLAttributes<HTMLImageElement>)} />;
  },
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

/** 按 `a.b.c` 路径取**当前语言**的真实文案并做 `{{x}}` 插值（与 i18next 的行为一致到够用）。 */
const LOCALES: Record<string, typeof en> = { en, zh };

function resolve(key: string, options?: Record<string, unknown>): string {
  const dict = LOCALES[i18nMock.language] ?? en;
  const raw = key
    .split('.')
    .reduce<unknown>((acc, part) => (acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[part] : undefined), dict);
  if (typeof raw !== 'string') return key;
  if (!options) return raw;
  return Object.entries(options).reduce((text, [name, value]) => text.replaceAll(`{{${name}}}`, String(value)), raw);
}

tMock.mockImplementation(resolve);

afterEach(cleanup);

const product = (over: Partial<ProductResponse> = {}): ProductResponse => ({
  id: 5,
  companyCode: 'KV-001',
  installationMethod: 'screw',
  installationMethodName: 'screw',
  material: 'steel',
  materialName: 'steel',
  seriesId: 3,
  seriesSlug: 'one-bar',
  subtype: '',
  imagePath: '/assets/images/products/handle.jpg',
  images: [],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  // T03 聚合字段：多值/数组置空（详情页对它们都有空兜底）。
  // `category`/`style` 可空但 openapi-typescript 在 `$ref` 旁丢掉 null，本地类型只写可选，
  // 故夹具中省略它们（用 `undefined` 语义）而非显式写 `null`。
  materials: [],
  finishes: [],
  variants: [],
  productImages: [],
  // 名称/系列名已随 B11 迁到翻译表：询价正文里的系列名走 pickTranslated（按访客语言取）。
  // ⚠️ 带 `reviewStatus: 'reviewed'`：取值口径是严格白名单，缺了它这些夹具会被当成不可读。
  translations: {
    zh: { name: '1条形拉手', reviewStatus: 'reviewed' },
    en: { name: '1-Bar Handle', reviewStatus: 'reviewed' },
  },
  seriesTranslations: {
    zh: { name: '1条形', reviewStatus: 'reviewed' },
    en: { name: '1-Bar Handle Series', reviewStatus: 'reviewed' },
  },
  ...over,
});

describe('产品详情页「咨询此系列」（OP-26）', () => {
  it('链接显式带 type=project，正文预填访客语言的系列名与 slug', () => {
    render(<ProductDetailClient product={product()} relatedProducts={[]} />);

    const link = screen.getByRole('link', { name: /Ask about this series/ });
    const href = decodeURIComponent(link.getAttribute('href') ?? '');

    expect(href.startsWith('/contact?')).toBe(true);
    // 显式类型：退回"嗅探文案"的话，其余 9 种语言下下拉框与提示条都不生效。
    expect(href).toContain('type=project');
    expect(href).toContain('subject=');
    expect(href).toContain('message=');
    // 显示名（访客语言）+ slug（语言无关）都要带过去。
    expect(href).toContain('1-Bar Handle Series');
    expect(href).toContain('one-bar');
  });

  it('中文访客拿到中文系列名，URL 里的 slug 不变', () => {
    i18nMock.language = 'zh';
    try {
      render(<ProductDetailClient product={product()} relatedProducts={[]} />);
      const href = decodeURIComponent(
        screen.getByRole('link', { name: /咨询此系列/ }).getAttribute('href') ?? '',
      );
      expect(href).toContain('1条形');
      expect(href).toContain('one-bar');
      expect(href).toContain('type=project');
    } finally {
      i18nMock.language = 'en';
    }
  });

  it('响应省略 variants 键时不崩，且不渲染变体选择器', () => {
    // 历史零变体数据 / 「创建零变体」校验上线前的行可能让后端直接省略该键。
    // 修复前这里是 `product.variants.length`，运行时读到 undefined 会整页崩。
    render(<ProductDetailClient product={product({ variants: undefined })} relatedProducts={[]} />);

    expect(screen.getByRole('heading', { level: 1, name: '1-Bar Handle' })).toBeDefined();
    expect(screen.queryByRole('group', { name: 'Available Options' })).toBeNull();
  });

  it('没有系列的产品不渲染该入口（不产生空系列名/空 slug 的链接）', () => {
    render(
      <ProductDetailClient
        product={product({ seriesSlug: '', seriesTranslations: {} })}
        relatedProducts={[]}
      />,
    );
    expect(screen.queryByRole('link', { name: /Ask about this series/ })).toBeNull();
  });
});

describe('产品详情页放大灯箱与手机端常驻操作', () => {
  afterEach(() => {
    document.body.style.overflow = '';
  });

  it('放大按钮声明 aria-haspopup=dialog；点击开真灯箱、Esc 关闭并还原滚动', () => {
    render(<ProductDetailClient product={product()} relatedProducts={[]} />);

    const zoom = screen.getByRole('button', { name: 'Zoom in' });
    expect(zoom.getAttribute('aria-haspopup')).toBe('dialog');
    expect(zoom.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(zoom);
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(zoom.getAttribute('aria-expanded')).toBe('true');
    expect(document.body.style.overflow).toBe('hidden');
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).toBe('');
  });

  it('主图无图时不渲染放大按钮与灯箱', () => {
    render(
      <ProductDetailClient
        product={product({ imagePath: '', images: [], productImages: [] })}
        relatedProducts={[]}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Zoom in' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('手机端底部常驻操作条与信息栏主 CTA 同文案（同一询价路径）', () => {
    render(<ProductDetailClient product={product()} relatedProducts={[]} />);
    // 常驻条 + 信息栏各有一个「获取报价」，两者都指向 /contact。
    const quotes = screen.getAllByRole('link', { name: /quote/i });
    expect(quotes.length).toBeGreaterThanOrEqual(2);
    for (const link of quotes) {
      expect(link.getAttribute('href')).toBe('/contact');
    }
  });
});
