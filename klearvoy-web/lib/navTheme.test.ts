import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PROJECT_ROOT } from './sourceScan';
import { DARK_HERO_ROUTES, hasDarkHero, NAV_OFFSET_CLASS } from './navTheme';

/**
 * 导航栏主题守卫（OP-10）。
 *
 * **守的是什么**：`lib/navTheme.ts` 里那份"哪些页面顶部有深色 hero"的名单，
 * 与页面源码**实际**的样子一致。
 *
 * **为什么值得一个测试**：导航栏未滚动时透明、里面全是白字。名单一旦与源码脱节，
 * 坏法是"某页导航栏看不见"——不报错、测试不红、只在特定页面出现。
 * `/privacy` 与 `/products/[id]` 已经这样漏过一次（白字落在 `#f9fafb` 上只有 **1.03:1**）。
 * 名单是**静态**的，所以静态检查就能盯住它。
 *
 * **两个方向都守**：
 * - 登记为"深色"的页面，源码里必须真的有 `bg-zinc-950` 或 `bg-ink`（否则 hero 被删了、名单残留 → 导航栏隐形）；
 * - 登记为"浅色"的页面，源码里必须真的没有这两种深色底（否则新加了深色 hero 却没登记 → 实底导航栏压住 hero 一截）。
 */

/**
 * 路由 → 承载该页顶部区块的源文件。
 *
 * `page.tsx` 多数只做 metadata 再渲染 Client 组件，hero 的 `bg-zinc-950` 在 Client 里，
 * 所以这里指到 Client 文件。`dark` 与 `DARK_HERO_ROUTES` 的一致性由下面第一条断言钉住。
 */
const ROUTES: Record<string, { file: string; dark: boolean }> = {
  '/': { file: 'app/HomeClient.tsx', dark: true },
  '/about': { file: 'app/about/AboutClient.tsx', dark: true },
  '/products': { file: 'app/products/ProductsClient.tsx', dark: true },
  '/cases': { file: 'app/cases/CasesClient.tsx', dark: true },
  '/news': { file: 'app/news/NewsClient.tsx', dark: true },
  '/contact': { file: 'app/contact/ContactClient.tsx', dark: true },
  '/download': { file: 'app/download/DownloadClient.tsx', dark: true },
  '/privacy': { file: 'app/privacy/PrivacyClient.tsx', dark: false },
  '/products/[id]': { file: 'app/products/[id]/ProductDetailClient.tsx', dark: false },
};

/** 深色 hero 的两种底：旧版 zinc-950，以及青砚 v4 的 Ink。首页/产品列表在 #186 合并前仍是前者。 */
const DARK_HERO_MARKERS = ['bg-zinc-950', 'bg-ink'] as const;

const read = (rel: string) => readFileSync(join(PROJECT_ROOT, rel), 'utf8');

const hasDarkHeroMarker = (source: string) =>
  DARK_HERO_MARKERS.some((marker) => source.includes(marker));

describe('导航栏主题（OP-10 守卫）', () => {
  it('名单与页面源码的"深色 hero"集合一致', () => {
    const declared = Object.entries(ROUTES)
      .filter(([, v]) => v.dark)
      .map(([k]) => k)
      .sort();
    expect(
      declared,
      'DARK_HERO_ROUTES 与 lib/navTheme.test.ts 的 ROUTES 不一致：' +
        '往名单里加/删路由时，这张表也要跟着改（反之亦然）。',
    ).toEqual([...DARK_HERO_ROUTES].sort());
  });

  it('登记为深色 hero 的页面，源码里确实有 bg-zinc-950 或 bg-ink', () => {
    const offenders = Object.entries(ROUTES)
      .filter(([, v]) => v.dark)
      .filter(([, v]) => !hasDarkHeroMarker(read(v.file)))
      .map(([route, v]) => `${route} → ${v.file}（找不到 ${DARK_HERO_MARKERS.join(' / ')}）`);
    expect(
      offenders,
      '这些页面登记为"顶部有深色 hero"，但源码里已经没有深色 hero 了。\n' +
        '透明导航栏的前提消失 → 白字会落在浅底上，整条导航栏（含汉堡按钮）看不见。\n' +
        '要么把 hero 加回来，要么把它从 lib/navTheme.ts 的 DARK_HERO_ROUTES 里删掉：\n' +
        offenders.join('\n'),
    ).toEqual([]);
  });

  it('登记为浅色的页面，源码里确实没有深色 hero 底（有的话该登记进名单）', () => {
    const offenders = Object.entries(ROUTES)
      .filter(([, v]) => !v.dark)
      .filter(([, v]) => hasDarkHeroMarker(read(v.file)))
      .map(([route, v]) => `${route} → ${v.file}`);
    expect(
      offenders,
      '这些页面新加了深色 hero。此时导航栏是实底（80px、不透明），会压住 hero 顶部一截——\n' +
        '若希望它像其它页一样"导航栏浮在 hero 上"，把它加进 lib/navTheme.ts 的 DARK_HERO_ROUTES：\n' +
        offenders.join('\n'),
    ).toEqual([]);
  });

  it('hasDarkHero 是精确匹配，不做前缀', () => {
    // 这个 bug 的成因正是前缀匹配：/products 有深色 hero，/products/[id] 没有。
    expect(hasDarkHero('/products')).toBe(true);
    expect(hasDarkHero('/products/1')).toBe(false);
    expect(hasDarkHero('/')).toBe(true);
    expect(hasDarkHero('/privacy')).toBe(false);
    // 未登记的页面一律走实底（默认安全方向）
    expect(hasDarkHero('/some/new/page')).toBe(false);
    expect(hasDarkHero(null)).toBe(false);
    expect(hasDarkHero(undefined)).toBe(false);
  });

  it('耦合：实底导航栏高度仍是 py-3 + h-14，与 NAV_OFFSET_CLASS 对得上', () => {
    // NAV_OFFSET_CLASS（pt-20 = 80px）必须等于实底导航栏高度 = py-3×2 + h-14。
    // 改导航栏内边距/行高时这条会红，提示同步 lib/navTheme.ts 的取值。
    const navbar = read('components/layout/Navbar.tsx');
    expect(navbar, 'Navbar 里找不到实底态的 py-3（改高度后要同步 NAV_OFFSET_CLASS）').toContain('py-3');
    expect(navbar, 'Navbar 里找不到内层 h-14（改高度后要同步 NAV_OFFSET_CLASS）').toContain('h-14');
    // pt-20 = 5rem = 80px；py-3 = 12px×2 + h-14 = 56px → 80px
    expect(NAV_OFFSET_CLASS).toBe('pt-20');
  });

  it('守卫自身有效：扫描器确实读到了源码（防空转通过）', () => {
    // 上面几条"全绿"也可能是路径写错、文件读不到。用必然存在的模式反证。
    expect(read(ROUTES['/']!.file).length).toBeGreaterThan(0);
    expect(read(ROUTES['/']!.file)).toContain('bg-zinc-950');
  });
});
