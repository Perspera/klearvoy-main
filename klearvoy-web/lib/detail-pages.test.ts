import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PROJECT_ROOT, collectSourceFiles, stripComments } from './sourceScan';

/**
 * 新闻 / 案例详情页的接线守卫（OP-09 前端半边）。
 *
 * 这一批改动里有四件事**坏了也不会报错**，所以只能靠断言拦：
 *
 * 1. **段级 `loading.tsx`**：`app/news/` 或 `app/cases/` 下出现 `loading.tsx` 会形成
 *    Suspense 边界并罩住子路由，shell 先以 200 flush，页面里的 `notFound()` 随后
 *    就改不动状态码 —— 不存在的 id 变成"内容正确、状态码 200"的软 404
 *    （OP-86 在生产构建里实测过，`/products/[id]` 曾因此连挂两道）。
 * 2. **卡片 href 指回列表页**：写回 `/news` 页面照样渲染、点击照样有反应，只是原地打转；
 *    文章永远拿不到独立 URL，做这一批的意义就没了。
 * 3. **详情页被改成客户端组件**：整页都是内容、没有交互，做成服务端组件才有
 *    "正文零客户端 JS + 首屏 HTML 即全文"；而且可见面包屑与 BreadcrumbList 的文案
 *    出自同一个 `dict` 对象，改成客户端组件后这条一致性就不再有结构性保证。
 * 4. **缺文章又走回 `notFound()`**：详情打不开时要显示「暂无」空态，
 *    不能再渲染站点 404。空态有标题和两条去处，也不是一篇空白文章。
 *
 * 断言方式参考 `lib/series-page.test.ts`：路由层级用 `existsSync`，段级文件用
 * `collectSourceFiles`，站内入口用源码扫描 + 反证。
 */

const NEWS_DETAIL = join(PROJECT_ROOT, 'app', 'news', '[id]', 'page.tsx');
const CASES_DETAIL = join(PROJECT_ROOT, 'app', 'cases', '[id]', 'page.tsx');

/** 两个列表页的客户端层：整卡链接就写在里面。 */
const NEWS_CLIENT = 'app/news/NewsClient.tsx';
const CASES_CLIENT = 'app/cases/CasesClient.tsx';

/**
 * "整卡链回列表页"的写法：`href` 后不远处出现 `"/news"` / `'/cases'` / `` `/news` ``。
 * 用字面量而不是路径函数，因为要抓的正是"有人把 `newsDetailPath(id)` 换回了 `/news`"。
 */
const HREF_TO_LIST_ITSELF = /href[^\n]{0,40}["'`]\/(?:news|cases)["'`]/g;

/** 覆盖式链接的类名签名（筛选条 chip 里的 `rounded-2xl` 与 `cursor-pointer` 不相邻）。 */
const COVERING_LINK = 'cursor-pointer rounded-2xl';

function readSource(relPath: string): string {
  return stripComments(readFileSync(join(PROJECT_ROOT, relPath), 'utf8'));
}

function countOf(source: string, token: string): number {
  return source.split(token).length - 1;
}

/** 在单个文件里跑匹配器，返回 `相对路径:行号  命中内容`，方便直接贴进失败信息。 */
function scanOne(relPath: string, matcher: RegExp): string[] {
  const source = readSource(relPath);
  const hits: string[] = [];
  for (const match of source.matchAll(matcher)) {
    const line = source.slice(0, match.index).split('\n').length;
    hits.push(`${relPath}:${line}  ${match[0]}`);
  }
  return hits;
}

describe('详情页路由与段级 loading（OP-09）', () => {
  it('路由落在 /news/[id] 与 /cases/[id]', () => {
    expect(existsSync(NEWS_DETAIL), 'app/news/[id]/page.tsx 必须存在').toBe(true);
    expect(existsSync(CASES_DETAIL), 'app/cases/[id]/page.tsx 必须存在').toBe(true);
  });

  it('两段下都没有段级 loading.tsx（否则 notFound() 会退化成软 404）', () => {
    for (const dir of ['app/news', 'app/cases']) {
      const files = collectSourceFiles(join(PROJECT_ROOT, dir));
      // 防空转：扫不到文件时下面那条断言会"全绿"，等于守卫没生效。
      expect(files.length, `扫不到 ${dir} 下的源码，守卫会空转`).toBeGreaterThan(0);
      const loading = files.filter((f) => /[\\/]loading\.tsx?$/.test(f));
      expect(loading, `${dir} 下的段级 loading 会罩住子路由，让 notFound() 改不动状态码`).toEqual([]);
    }
  });
});

describe('详情页是服务端组件，缺文章走暂无空态（OP-09）', () => {
  for (const [label, relPath] of [
    ['新闻', 'app/news/[id]/page.tsx'],
    ['案例', 'app/cases/[id]/page.tsx'],
  ] as const) {
    it(`${label}详情页：无 'use client'、缺文章不 notFound()、canonical 指向自身`, () => {
      const source = readSource(relPath);

      expect(
        /^\s*['"]use client['"]/m.test(source),
        '详情页是纯内容页，改成客户端组件会丢掉"正文零客户端 JS"与面包屑同源这两个收益'
      ).toBe(false);
      expect(source, '找不到文章时渲染暂无空态，不再调用 notFound()').not.toContain('notFound()');
      expect(source, '缺文章必须走到 ArticleMissing').toContain('ArticleMissing');
      expect(source, '空态标题必须来自 missingTitle').toContain('missingTitle');
      expect(source, 'canonical 必须指向详情页自身').toContain('canonical:');
      // 可见面包屑与 BreadcrumbList 的文案同源：都取自 dictFor(lang)
      expect(source, '面包屑文案必须取自 dict，不能硬编码').toContain('dictFor(');
    });
  }

  it('两个详情页都输出 Article 结构化数据，且带 mainEntityOfPage', () => {
    for (const relPath of ['app/news/[id]/page.tsx', 'app/cases/[id]/page.tsx']) {
      const source = readSource(relPath);
      expect(source, `${relPath} 缺 Article`).toContain("'@type': 'Article'");
      // Article 缺 url/mainEntityOfPage 属于无效结构化数据 —— 这正是此前做不了的原因：
      // 文章当时没有独立 URL（只有弹窗）。
      expect(source, `${relPath} 缺 mainEntityOfPage`).toContain('mainEntityOfPage');
      expect(source, `${relPath} 缺 BreadcrumbList`).toContain("'@type': 'BreadcrumbList'");
    }
  });
});

describe('列表卡片指向详情页（OP-09）', () => {
  it('站内没有任何 href 直接指向列表页本身', () => {
    expect(scanOne(NEWS_CLIENT, HREF_TO_LIST_ITSELF), '整卡应指向 /news/<id>').toEqual([]);
    expect(scanOne(CASES_CLIENT, HREF_TO_LIST_ITSELF), '整卡应指向 /cases/<id>').toEqual([]);
  });

  it('每一个覆盖式链接都配一次详情路径调用（数量必须相等）', () => {
    const news = readSource(NEWS_CLIENT);
    // 首页精选卡 + 列表卡 = 2 个覆盖式链接
    expect(countOf(news, COVERING_LINK)).toBe(2);
    expect(countOf(news, 'newsDetailPath(')).toBe(countOf(news, COVERING_LINK));

    const cases = readSource(CASES_CLIENT);
    expect(countOf(cases, COVERING_LINK)).toBe(1);
    expect(countOf(cases, 'caseDetailPath(')).toBe(countOf(cases, COVERING_LINK));
  });

  it('反证：匹配器认得出"链回列表页"，且不误判详情路径与 CTA', () => {
    expect(HREF_TO_LIST_ITSELF.test('href="/news"')).toBe(true);
    HREF_TO_LIST_ITSELF.lastIndex = 0;
    expect(HREF_TO_LIST_ITSELF.test('href={`/cases`}')).toBe(true);
    HREF_TO_LIST_ITSELF.lastIndex = 0;
    expect(HREF_TO_LIST_ITSELF.test('href={newsDetailPath(article.id)}')).toBe(false);
    HREF_TO_LIST_ITSELF.lastIndex = 0;
    expect(HREF_TO_LIST_ITSELF.test('href={caseDetailPath(c.id)}')).toBe(false);
    HREF_TO_LIST_ITSELF.lastIndex = 0;
    // 详情页自己的"返回列表"与 CTA 不算违规（那里链回列表页正是要的）
    expect(HREF_TO_LIST_ITSELF.test('href="/contact"')).toBe(false);
    HREF_TO_LIST_ITSELF.lastIndex = 0;
  });
});
