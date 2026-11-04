import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PROJECT_ROOT, collectSourceFiles, scan } from './sourceScan';

/**
 * 系列落地页的接线守卫（OP-24）。
 *
 * 这里守的三件事**都不会让页面看起来坏掉**，所以只能靠断言拦：
 *
 * 1. **路由层级**：`app/products/[id]` 与 `app/products/[slug]` 是两个同级动态段，无法共存
 *    —— `/products/one-bar` 会先落进 `[id]`，再因为 `Number('one-bar')` 是 NaN 而 404。
 *    系列页只能挂在 `/series/` 下。写错的表现是"系列页永远打不开"，但页面本身没报错。
 * 2. **段级 loading**：`app/series/` 下出现 `loading.tsx` 会形成 Suspense 边界并罩住子路由，
 *    shell 先以 200 flush，页面里的 `notFound()` 随后就改不动状态码 —— 不存在的系列变成
 *    "内容正确、状态码 200"的软 404（OP-86 在生产构建里实测过）。
 * 3. **站内入口**：导航必须指向 `/series/<key>`，而不是 `/products?series=<key>`。后者是
 *    同一个路径的不同查询串，搜索引擎只认 `/products` 一个 URL —— 系列页会变成没人指向的
 *    孤岛页，那样做这个页面就白做了。`/products` 页内的筛选状态仍走查询串（那是页内状态，
 *    不是导航，所以守卫只盯 `href`）。
 */

const SERIES_PAGE = join(PROJECT_ROOT, 'app', 'series', '[slug]', 'page.tsx');
const SERIES_DIR = join(PROJECT_ROOT, 'app', 'series');
const PRODUCTS_SLUG_DIR = join(PROJECT_ROOT, 'app', 'products', '[slug]');

/** 站内导航把"系列"链回筛选参数页的写法：`href` 后不远处出现 `/products?series=`。 */
const HREF_TO_QUERY_SERIES = /href[^\n]{0,120}\/products\?series=/g;

describe('系列落地页接线（OP-24）', () => {
  it('路由落在 /series/[slug]，且没有与它抢层级的 /products/[slug]', () => {
    expect(existsSync(SERIES_PAGE), 'app/series/[slug]/page.tsx 必须存在').toBe(true);
    expect(
      existsSync(PRODUCTS_SLUG_DIR),
      'app/products/[slug] 与 app/products/[id] 是两个同级动态段，无法共存'
    ).toBe(false);
  });

  it('系列段下没有段级 loading.tsx（否则 notFound() 会退化成软 404）', () => {
    const files = collectSourceFiles(SERIES_DIR);
    // 防空转：扫不到文件时下面那条断言会"全绿"，等于守卫没生效。
    expect(files.length, '扫不到 app/series 下的源码，守卫会空转').toBeGreaterThan(0);
    const loading = files.filter((f) => /[\\/]loading\.tsx?$/.test(f));
    expect(loading, '段级 loading 会罩住子路由，让 notFound() 改不动状态码').toEqual([]);
  });

  it('站内系列入口指向系列页，而不是同一个路径的查询串', () => {
    const hits = scan(HREF_TO_QUERY_SERIES);
    expect(
      hits,
      '系列导航应指向 /series/<key>；/products?series= 只留给 /products 页内的筛选状态'
    ).toEqual([]);
  });

  it('反证：匹配器认得出 href 指向查询串，也不会把系列页链接误判成它', () => {
    expect(HREF_TO_QUERY_SERIES.test('href={`/products?series=${key}`}')).toBe(true);
    HREF_TO_QUERY_SERIES.lastIndex = 0;
    expect(HREF_TO_QUERY_SERIES.test('href={`/series/${key}`}')).toBe(false);
    HREF_TO_QUERY_SERIES.lastIndex = 0;
    // 不带 href 的查询串（筛选条用 pushState 改 URL）不算违规
    expect(HREF_TO_QUERY_SERIES.test("window.history.pushState(null, '', `/products?series=${x}`)")).toBe(
      false
    );
    HREF_TO_QUERY_SERIES.lastIndex = 0;
  });

  it('产品列表走页码而不是拼全量或写死第一页', () => {
    const page = readFileSync(SERIES_PAGE, 'utf8');
    expect(page).toContain('buildSeriesProductsApiPath');
    expect(page).toContain('seriesPageOverflowTarget');
    expect(page).toContain('totalElements');
    expect(page).not.toContain('loadSeriesProducts');
    expect(page).not.toMatch(/page=0&size=/);
    const grid = readFileSync(join(SERIES_DIR, '[slug]', 'SeriesProducts.tsx'), 'utf8');
    expect(grid).toContain('seriesPageHref');
    expect(grid).toContain('Pagination');
  });
});
