import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PROJECT_ROOT, SCAN_DIRS, collectSourceFiles, stripComments } from './sourceScan';
import { DEFAULT_LANG } from './lang';

/**
 * SEO 语言口径守卫（OP-23）。
 *
 * **守的是一条"很容易半途而废"的链路**：站点不存在 `/en`、`/zh` 这类语言路由
 * （语言靠客户端 cookie 切换），爬虫不带 cookie 时 `DEFAULT_LANG = 'en'` 决定了
 * 它们永远拿到英文页面。给"只有一套 URL"的站点声明 hreflang，等于让搜索引擎去抓
 * 不存在的路径 —— 这不是"少做一点"，而是**主动制造坏信号**。
 *
 * 反过来，如果哪天真的加了 `/[lang]/` 路由（OP-38），那就必须同时补 hreflang 与
 * 各自的 canonical。所以这条断言写成**双向**的：
 *   - 没有 `app/[lang]/` 目录 → 全仓不得出现 `alternates.languages`
 *   - 有了 `app/[lang]/` 目录 → 必须出现（否则"加了路由却忘了声明"会静默上线）
 * 任何一半缺失都会红，逼着改的人把口径一起更新，而不是只做一半。
 */

/** 匹配 `alternates: { … languages: … }`（跨行），只看 `alternates` 块内部。 */
const ALTERNATES_WITH_LANGUAGES = /alternates\s*:\s*\{[\s\S]{0,400}?\blanguages\b/g;

/** 语言路由的目录名（App Router 的动态段写法）。 */
const LANG_ROUTE_DIR = join(PROJECT_ROOT, 'app', '[lang]');

function filesDeclaringHreflang(): string[] {
  const hits: string[] = [];
  for (const dir of SCAN_DIRS) {
    for (const file of collectSourceFiles(join(PROJECT_ROOT, dir))) {
      const source = stripComments(readFileSync(file, 'utf8'));
      if (ALTERNATES_WITH_LANGUAGES.test(source)) hits.push(file);
      // 正则带 /g，复用前重置 lastIndex，否则下一次 test 会从上一次的位置继续。
      ALTERNATES_WITH_LANGUAGES.lastIndex = 0;
    }
  }
  return hits;
}

describe('SEO 语言口径（OP-23：SEO 只做 en）', () => {
  it('hreflang 的声明与 /[lang]/ 路由是否存在，两者必须一致', () => {
    const hasLangRoute = existsSync(LANG_ROUTE_DIR);
    const declaring = filesDeclaringHreflang();

    if (hasLangRoute) {
      // 有了语言路由却仍不声明 hreflang：多语言页面会被当成重复内容。
      expect(declaring.length, '存在 app/[lang]/ 路由，必须声明 alternates.languages（hreflang）').toBeGreaterThan(0);
    } else {
      // 没有语言路由却声明 hreflang：让搜索引擎去抓不存在的路径。
      expect(declaring, '不存在 app/[lang]/ 路由，不得声明 alternates.languages').toEqual([]);
    }
  });

  it('默认语言是 en（爬虫不带 cookie 时拿到的就是它）', () => {
    // 这条是上面整段推理的前提：如果默认语言改成 zh，SEO 口径就要重写。
    expect(DEFAULT_LANG).toBe('en');
  });

  it('反证：匹配器认得出真的 hreflang 声明，也不会把 canonical 误判成它', () => {
    const withHreflang = "alternates: { canonical: SITE_URL, languages: { 'en-US': '/en' } }";
    const canonicalOnly = 'alternates: { canonical: SITE_URL }';
    expect(ALTERNATES_WITH_LANGUAGES.test(withHreflang)).toBe(true);
    ALTERNATES_WITH_LANGUAGES.lastIndex = 0;
    expect(ALTERNATES_WITH_LANGUAGES.test(canonicalOnly)).toBe(false);
    ALTERNATES_WITH_LANGUAGES.lastIndex = 0;
  });
});
