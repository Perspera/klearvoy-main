// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ProductCard from './ProductCard';
import type { ProductResponse } from '@/lib/api';

/**
 * 产品卡片的版式约束 + 焦点流。
 *
 * 版式那几条都是"在无数据/单卡情况下看不出来、只有在栅格里并排才暴露"的问题：
 * <ol>
 *   <li>**竖卡**（样卡 v4）：图在上（4:3）、型号 / 标题 / 简介在下。
 *       `sm:flex-row` 会在多列里把横卡挤扁。</li>
 *   <li>**CTA 底部对齐**（E6）：栅格里同一行的卡片等高，描述长短不同时，
 *       若文本列用 `justify-center`，CTA 就会跟着内容高低不齐。改成 `mt-auto` 后
 *       一行卡片的 CTA 落在同一条线上。</li>
 *   <li>**系列徽章**：压在图上的单色胶囊，不再是六彩 pastel。</li>
 *   <li>**查看详情始终可见**：窄屏没有悬停，关键操作不能只在 `group-hover` 时出现。</li>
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
  installationMethod: 'screw',
  installationMethodName: 'screw',
  material: 'steel',
  materialName: 'steel',
  seriesId: 7,
  seriesSlug: 'kv-700',
  subtype: '',
  imagePath: '/assets/images/products/hinge.jpg',
  images: [],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  // T03 聚合字段：多值/数组置空（卡片对它们都有空兜底）。
  // `category`/`style` 可空但 openapi-typescript 在 `$ref` 旁丢掉 null，本地类型只写可选，
  // 故夹具中省略它们（用 `undefined` 语义）而非显式写 `null`。
  materials: [],
  finishes: [],
  variants: [],
  productImages: [],
  // 名称/系列名已随 B11 迁到翻译表：卡片按 `lang` 走 pickTranslated 取值（回退链见 lib/translations.ts）。
  // ⚠️ 带 `reviewStatus: 'reviewed'`：取值口径是严格白名单，缺了它这些夹具会被当成不可读。
  translations: {
    zh: { name: '阻尼铰链', reviewStatus: 'reviewed' },
    en: { name: 'Soft-close Hinge', reviewStatus: 'reviewed' },
  },
  seriesTranslations: {
    zh: { name: 'KV-700', reviewStatus: 'reviewed' },
    en: { name: 'KV-700', reviewStatus: 'reviewed' },
  },
  ...over,
});

describe('ProductCard', () => {
  afterEach(() => cleanup());

  it('竖卡：图在上（4:3），sm 起不再横排', () => {
    const { container } = render(<ProductCard product={product()} lang="en" />);
    const article = container.querySelector('article') as HTMLElement;

    expect(article.className).toContain('flex-col');
    expect(article.className).not.toMatch(/\bsm:flex-row\b/);

    const thumb = screen.getByRole('img').parentElement as HTMLElement;
    expect(thumb.className).toContain('aspect-[4/3]');
    expect(thumb.className).toContain('w-full');
    expect(thumb.className).not.toMatch(/\bsm:w-/);

    const heading = screen.getByRole('heading', { level: 3 });
    // 图在标题之前（竖卡），而不是并排的左图右文。
    expect(thumb.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('有已审描述时简介用描述，底下的材质行不再把同一句再抄一遍', () => {
    render(
      <ProductCard
        product={product({
          translations: {
            en: {
              name: 'Soft-close Hinge',
              description: 'Clip-on hinge with damping.',
              reviewStatus: 'reviewed',
            },
          },
        })}
        lang="en"
      />,
    );

    const blurb = screen.getByText('Clip-on hinge with damping.');
    expect(blurb.tagName).toBe('P');
    const material = screen.getByRole('link', { name: /products\.material/ });
    expect(blurb.compareDocumentPosition(material) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('型号在标题上方，用青瓷而不是黄铜', () => {
    render(<ProductCard product={product()} lang="en" />);

    const sku = screen.getByText('KV');
    expect(sku.className).toContain('text-accent');
    expect(sku.className).toContain('uppercase');
    expect(sku.className).not.toMatch(/amber|yellow|brass|#C4A484/i);
    expect(sku.compareDocumentPosition(screen.getByRole('heading', { level: 3 })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('查看详情始终在版式里，不靠悬停才出现', () => {
    render(<ProductCard product={product()} lang="en" />);

    const visual = screen.getByText('products.viewDetails');
    expect(visual.getAttribute('aria-hidden')).toBe('true');
    expect(visual.className).toContain('text-accent-deep');
    expect(visual.className).not.toMatch(/opacity-0|group-hover:opacity|sr-only|\bhidden\b/);
  });

  it('CTA 簇底部对齐：mt-auto 挂在操作区上，文本列不再 justify-center', () => {
    render(<ProductCard product={product()} lang="en" />);

    const visual = screen.getByText('products.viewDetails');
    const cluster = visual.closest('[class*="mt-auto"]') as HTMLElement;
    expect(cluster).toBeTruthy();

    const textColumn = cluster.parentElement as HTMLElement;
    expect(textColumn.className).toContain('flex-col');
    // justify-center 与 mt-auto 同时存在时，auto margin 会先吸走全部剩余空间、
    // 让 justify-* 失效——留着只会让人误以为是它在生效。
    expect(textColumn.className).not.toContain('justify-center');
  });

  it('系列徽章压在图上，单色胶囊，不再是 pastel', () => {
    render(<ProductCard product={product()} lang="en" />);

    const badge = screen.getByText('KV-700');
    expect(badge.className).toContain('rounded-full');
    expect(badge.className).toMatch(/bg-ink/);
    expect(badge.className).not.toMatch(/blue|amber|emerald|violet|rose|cyan/);
    expect(badge.closest('[class*="aspect-"]')).not.toBeNull();
  });

  it('"定制"按钮压在整卡链接之上（z-10），否则会被 stretched link 盖住点不到', () => {
    const onCustomize = vi.fn();
    render(<ProductCard product={product()} lang="en" onCustomize={onCustomize} />);

    const btn = screen.getByRole('button', { name: /products.customize/ });
    expect(btn.className).toContain('z-10');
    // 次按钮：描边，焦点环与 44px 命中区由 .btn-secondary 提供。
    // 列表一屏十二条，墨色实底会压过型号和品名。
    expect(btn.className).toContain('btn-secondary');
    expect(btn.className).not.toContain('btn-primary');
    // 竖卡列宽窄，定制按钮独占一行且始终可见，不能挤在「查看详情」旁边、也不能只在悬停时出现。
    expect(btn.className).toContain('w-full');
    expect(btn.className).not.toMatch(/opacity-0|group-hover:opacity/);
  });

  it('缺图时不渲染破图，用型号排印占位', () => {
    const { container } = render(<ProductCard product={product({ imagePath: '', images: [], companyCode: 'KV-100' })} lang="en" />);

    expect(screen.queryByRole('img')).toBeNull();
    const well = container.querySelector('[class*="aspect-"]') as HTMLElement;
    expect(well.textContent).toContain('KV-100');
    expect(well.querySelector('svg')).toBeNull();
  });

  it('品名等于型号时文本列只写一次', () => {
    const { container } = render(
      <ProductCard
        product={product({
          companyCode: 'TABLE',
          imagePath: '',
          images: [],
          translations: { en: { name: 'TABLE', reviewStatus: 'reviewed' } },
        })}
        lang="en"
      />,
    );

    const heading = screen.getByRole('heading', { level: 3 });
    expect(heading.textContent).toBe('TABLE');
    // 图区已经用大号型号占位，标题只留给读屏。
    expect(heading.className).toContain('sr-only');
    const well = container.querySelector('[class*="aspect-"]') as HTMLElement;
    expect(well.textContent).toContain('TABLE');
    expect(well.contains(heading)).toBe(false);
    const visibleModel = [...well.querySelectorAll('span')].filter((node) => node.textContent === 'TABLE');
    expect(visibleModel).toHaveLength(1);
  });

  it('有图且品名等于型号时，标题列只留一条青瓷型号', () => {
    render(
      <ProductCard
        product={product({
          companyCode: 'TABLE',
          imagePath: '/assets/images/products/hinge.jpg',
          images: [],
          translations: { en: { name: 'table', reviewStatus: 'reviewed' } },
        })}
        lang="en"
      />,
    );

    const heading = screen.getByRole('heading', { level: 3 });
    expect(heading.textContent).toBe('table');
    expect(heading.className).toContain('text-accent');
    expect(heading.className).not.toContain('sr-only');
    const column = heading.parentElement as HTMLElement;
    expect(column.querySelector('p')).toBeNull();
  });

  it('品名与型号不同时两行都保留', () => {
    render(<ProductCard product={product({ companyCode: 'KV' })} lang="en" />);

    expect(screen.getByText('KV').className).toContain('text-accent');
    const heading = screen.getByRole('heading', { level: 3 });
    expect(heading.textContent).toBe('Soft-close Hinge');
    expect(heading.className).toContain('text-ink');
  });

  /**
   * 焦点流（D3，OP-56 遗留）。
   *
   * stretched-link 的契约是"一个目标只有一个焦点"。当前形状是 **3 个** Tab 停靠点：
   * 材质链接（元信息行）→ 定制按钮（CTA 行）→ 整卡链接（stretched link，article 的最后一个子元素）。
   *
   * 为什么不再是 2 个：材质链接（B12/OP-70）是**有意**加进来的第二个目的地，它链到"按材质筛选"
   * 而不是本产品。这与"同一个目标出现两个焦点"那种缺陷不是一回事——后者是标题又变回 `<Link>`、
   * 或把视觉上的"查看详情"换成真 `<button>` 之类，会让读屏与键盘用户在同一张卡上白停一次。
   * 因此这里锁的是**确切的个数与顺序**，不是"至少 2 个"：个数一变就得回来交代。
   *
   * 验法：不用"数 className"，而是**真的按 Tab 键走一遍**——数元素只能证明形状，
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

    it('整卡恰好 3 个 Tab 停靠点：材质链接 → 定制按钮 → 整卡链接，之后离开卡片', async () => {
      const user = userEvent.setup();
      const { container } = render(
        <ProductCard product={product()} lang="en" onCustomize={vi.fn()} />,
      );
      const article = container.querySelector('article') as HTMLElement;

      const material = screen.getByRole('link', { name: /products\.material/ });
      const button = screen.getByRole('button', { name: /products\.customize/ });
      const cardLink = screen.getByRole('link', { name: /products\.viewDetails/ });

      expect(tabbableIn(article)).toHaveLength(3);

      // DOM 顺序决定 Tab 顺序：材质链接在元信息行（最靠前）→ 定制按钮在 CTA 行 →
      // stretched link 是 article 的最后一个子元素（最后）。
      await user.tab();
      expect(document.activeElement).toBe(material);
      await user.tab();
      expect(document.activeElement).toBe(button);
      await user.tab();
      expect(document.activeElement).toBe(cardLink);
      // 第四步必须已经离开这张卡——否则说明卡里还有第四个停靠点。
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
      // 整卡只有 2 个链接：材质筛选链接 + 整卡详情链接。标题若也变成链接就是 3 个，
      // 而"同一目标出现两个焦点"正是这条守卫要拦的。
      expect(screen.getAllByRole('link')).toHaveLength(2);
    });

    it('整卡链接的可访问名来自 aria-label（不把整卡文案算进去）', () => {
      render(<ProductCard product={product()} lang="en" onCustomize={vi.fn()} />);

      // 必须按名字取：卡片里现在有 2 个链接，`getByRole('link')` 会因歧义抛错。
      const link = screen.getByRole('link', { name: /products\.viewDetails/ });
      // 未装 jest-dom，故直接对 aria-label 取值断言——它就是该链接唯一的可访问名来源
      // （链接内没有文本内容，只有铺满卡片的空盒）。名字按 `lang` 取英文名。
      expect(link.getAttribute('aria-label')).toBe('products.viewDetails — Soft-close Hinge');
      expect(link.textContent).toBe('');
      // 卡片正文不该混进可访问名——若混进来，读屏会把整段描述念一遍。
      // （材质那段的文本正好是 'steel'，可用来验"没串味"。）
      expect(link.getAttribute('aria-label')).not.toMatch(/defaultDescription|steel/);
    });

    it('不传 onCustomize 时剩 2 个停靠点（材质链接 + 整卡链接），不会留一个不可达的按钮位', async () => {
      const user = userEvent.setup();
      const { container } = render(<ProductCard product={product()} lang="en" />);
      const article = container.querySelector('article') as HTMLElement;

      expect(screen.queryByRole('button')).toBeNull();
      expect(tabbableIn(article)).toHaveLength(2);

      await user.tab();
      expect(document.activeElement).toBe(screen.getByRole('link', { name: /products\.material/ }));
      await user.tab();
      expect(document.activeElement).toBe(
        screen.getByRole('link', { name: /products\.viewDetails/ }),
      );
    });
  });

  /**
   * 材质链接（B12/OP-70，T04 参数改为 `?material=`）。
   *
   * 这一项的全部价值都在"链到了对的地方"：服务端按 URL 取数，参数名/取值对不上**不报错**，
   * 只会安静地显示另一批产品（或全量）。所以拿显示名（`materialName`）去拼 URL，或写成旧的
   * `?category=`，都会得到一个"点了没反应、页面也不报错"的链接——这正是这条链路最容易写错的地方。
   */
  describe('材质链接：链到按材质筛选', () => {
    it('href 用后端材质码拼 ?material=，而不是显示名', () => {
      render(
        <ProductCard
          product={product({ material: 'stainless-steel', materialName: '不锈钢' })}
          lang="en"
        />,
      );

      const link = screen.getByRole('link', { name: /products\.material/ });
      expect(link.getAttribute('href')).toBe('/products?material=stainless-steel');
      // 可见文本是显示名、链接目标是代码——两者本来就不同，别把显示名塞进 URL。
      expect(link.textContent).toBe('不锈钢');
    });

    it('结构化材质优先：用 materials[0].code 拼链接，显示名取本地化名', () => {
      render(
        <ProductCard
          product={product({
            material: 'legacy-code',
            materialName: '遗留名',
            materials: [
              { code: 'STAINLESS', name: '', sortOrder: 0, translations: { en: { name: 'Stainless', reviewStatus: 'reviewed' } } },
            ],
          })}
          lang="en"
        />,
      );

      const link = screen.getByRole('link', { name: /products\.material/ });
      expect(link.getAttribute('href')).toBe('/products?material=STAINLESS');
      expect(link.textContent).toBe('Stainless');
    });

    it('没有材质码时退回纯文本，不渲染一个指向空筛选的链接', () => {
      render(
        <ProductCard
          product={product({ material: '', materialName: '不锈钢' })}
          lang="en"
          fallbackDescription="自定义描述"
        />,
      );

      // 只剩整卡那一个链接。
      expect(screen.getAllByRole('link')).toHaveLength(1);
      const label = screen.getByText('不锈钢');
      expect(label.tagName).toBe('SPAN');
      expect(label.closest('a')).toBeNull();
    });

    it('显示名只有空白时用材质码兜底显示，链接照样可用', () => {
      render(<ProductCard product={product({ material: 'steel', materialName: '   ' })} lang="en" />);

      const link = screen.getByRole('link', { name: /products\.material/ });
      expect(link.textContent).toBe('steel');
      expect(link.getAttribute('href')).toBe('/products?material=steel');
    });

    it('压在整卡链接之上（z-10），否则整卡链接会盖住它、点不到', () => {
      render(<ProductCard product={product()} lang="en" />);

      const link = screen.getByRole('link', { name: /products\.material/ });
      expect(link.className).toContain('z-10');
    });

    it('可访问名带上下文前缀，且包含可见文本（WCAG 2.5.3）', () => {
      render(<ProductCard product={product()} lang="en" />);

      const link = screen.getByRole('link', { name: /products\.material/ });
      const label = link.getAttribute('aria-label') as string;
      // 孤零零一个 "steel" 没有上下文，读屏用户听不出这是"按材质筛选"。
      expect(label).toBe('products.material: steel');
      expect(label).toContain(link.textContent as string);
    });
  });
});

describe('竖卡网格：列表、相关推荐、系列页与骨架同构', () => {
  // jsdom 测试里 import.meta.url 不是 file:，不能走 sourceScan 的 PROJECT_ROOT。
  // vitest 的 cwd 是 klearvoy-web（见 package.json 的 test 脚本与 CI working-directory）。
  const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');
  const gridExport = "export const productCardGridClassName = 'grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3'";

  it('网格类是手机 1 列、窄屏 2 列、桌面 3 列，且不带 use client', () => {
    const gridModule = read('components/products/product-card-grid.ts');
    expect(gridModule).toContain(gridExport);
    expect(gridModule).not.toMatch(/['"]use client['"]/);
    expect(read('components/products/ProductCard.tsx')).toContain('productCardGridClassName');
  });

  it('四处都引用同一网格类，卡片源码不再 sm:flex-row', () => {
    for (const rel of [
      'app/products/ProductsClient.tsx',
      'app/products/[id]/ProductDetailClient.tsx',
      'app/series/[slug]/SeriesProducts.tsx',
      'app/products/ProductsSkeleton.tsx',
    ]) {
      expect(read(rel), rel).toContain('productCardGridClassName');
    }
    expect(read('components/products/ProductCard.tsx')).not.toMatch(/\bsm:flex-row\b/);
    expect(read('app/products/ProductsSkeleton.tsx')).not.toMatch(/\bsm:flex-row\b/);
  });
});
