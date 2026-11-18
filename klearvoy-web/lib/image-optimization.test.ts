import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PROJECT_ROOT, SCAN_DIRS, scan, stripComments } from './sourceScan';
import { UNOPTIMIZE_REMOTE_IMAGES, isRemoteImage, unoptimizeImage } from './image-optimization';

/**
 * 图片优化口径守卫（OP-67 前置件）。
 *
 * **守的是什么**：全仓"远程图就跳过 Next 图片优化"的判断只准有一个入口——
 * `lib/image-optimization.ts` 的 `unoptimizeImage()`。`app/`、`components/` 与 `lib/`
 * （除该实现点自身外）**不许**再有人手写 `startsWith('http')`。
 *
 * **为什么值得一个测试**：OP-67 的下一步是"远程图要不要开优化"的受控 A/B，而那个结论依赖
 * "开关只在一处"。一旦有人在某个调用点顺手把手写判断加回去，对照组与实验组就混在一起了，
 * **测出来的差值没有意义，而且没人会发现**——因为页面照样能跑。本仓此前的 4 处手写判断
 * 就是这么长出来的。这个测试就是那条防线。
 *
 * **几条方向互补的断言**（少一条都不算数）：
 * ① 负向：扫描源码（含 `lib/`），断言**没有**手写判断残留；
 * ② 正向：开关打开时远程图确实被判为"跳过优化"（把开关写成 false 会红）；
 * ③ 按文件计数：每个文件的 `unoptimizeImage(` 调用点数**恰好**等于 EXPECTED_CALL_SITES，
 *    且表外文件零命中——只做 ① 的守卫在有人**删掉某一处调用点**时反而会变绿
 *    （"没人手写了"和"这处没人判断了"它分不出），而"4 处里漏一处"正是 OP-67 要防的失效模式。
 *    **失效的守卫比没有守卫更危险。**
 *
 * 与 `lib/rtl.test.ts` / `lib/design.test.ts` 共用 `lib/sourceScan.ts` 的扫描器（去注释 / 遍历源码）。
 */

/**
 * 手写的"远程图就跳过优化"判断。
 *
 * 要同时抓住两种形态（收敛前真实存在的写法）：
 *   JSX 属性：`unoptimized={images[0].startsWith('http')}`
 *   对象字段：`unoptimized: (group.image || '').startsWith('http'),`
 *
 * 用 `[\s\S]{0,120}?` 而不是 `[^\n]*`：允许属性与判断被换行拆开，同时用 120 字符的窗口上限
 * 避免跨语句误伤。值部分用 `https?` 前缀，`http` 与 `https` 两种都抓。
 */
const HANDWRITTEN_UNOPTIMIZED = /\bunoptimized\b[\s\S]{0,120}?startsWith\(\s*['"]https?['"]\s*\)/g;

/**
 * 手写的"远程图就跳过优化"判断（第二种形态）：**直接调用 `isRemoteImage()`**。
 *
 * `isRemoteImage` 同样是 export，写在 `unoptimized` 上会**绕过** `UNOPTIMIZE_REMOTE_IMAGES`
 * 开关——而它既不含 `startsWith('http')`、也不是 `unoptimizeImage(`，上面那条正则漏掉它。
 * 实测（2026-09-22）：探针写 `unoptimized={isRemoteImage(src)}` 时，只有上面那条正则的版本
 * **8 条全绿**——A/B 的对照组与实验组就这么悄悄分不开了。
 */
const DIRECT_IS_REMOTE = /\bunoptimized\b[\s\S]{0,120}?isRemoteImage\(/g;

/** 收敛后唯一的判断入口。 */
const UNOPTIMIZE_CALL = /\bunoptimizeImage\(/g;

/**
 * 负向扫描共用的扫描范围：`app/` + `components/` + `lib/`，只跳过唯一合法实现点自身
 * （`lib/image-optimization.ts` 里 `isRemoteImage` 内部就有合法的 `src.startsWith('http')`）。
 *
 * ⚠️ `lib` 只能这样按调用点临时扩展，**不能**写进 `sourceScan.ts` 的 `SCAN_DIRS` 常量——
 * 那会让 `lib/format.ts` 的 `pl: 'pl-PL'` 命中 RTL 守卫的物理类分支，把 `lib/rtl.test.ts` 打红。
 */
const scanForOffenders = (matcher: RegExp) =>
  scan(matcher, {
    dirs: [...SCAN_DIRS, 'lib'],
    skipFile: (rel) => rel === 'lib/image-optimization.ts',
  });

/**
 * 每个文件应有的 `unoptimizeImage(` 调用点数。
 *
 * **为什么按文件、而不是全局总数**：OP-67 的失效模式是"4 处里漏了一处"，全局总数挡不住它
 * （6→5 仍然 ≥ 4 → 绿），而"少一处"会让同一组里出现"部分图走优化、部分没走"，A/B 差值失去意义。
 *
 * 有意重构（合并/新增调用点）时**请更新本表**——红了是在提醒你"这里变了，确认一下"，
 * 不是在阻止你改。
 */
const EXPECTED_CALL_SITES: Record<string, number> = {
  'components/products/ProductCard.tsx': 1,
  'components/home/ProductShowcase.tsx': 2,
  'components/home/LatestNews.tsx': 1,
  // 主图集、缩略图条、全屏灯箱各一处。灯箱是详情页真实放大，与前两处走同一开关。
  'app/products/[id]/ProductDetailClient.tsx': 3,
  // 新闻 / 案例内容图（精选、列表、详情）。同文件的本地 Hero 装饰图不在此列。
  'app/news/NewsClient.tsx': 2,
  'app/news/[id]/page.tsx': 1,
  'app/cases/CasesClient.tsx': 1,
  'app/cases/[id]/page.tsx': 1,
};

/**
 * 新闻列表、新闻详情、案例列表、案例详情里的**内容图**。
 *
 * 这些页还有 `src="/assets/..."` 的本地 Hero 装饰图：它们不走 OSS，也不该被这次登记拉进来。
 * 内容图的 `src` 是表达式（CMS / OSS），慢 OSS 与 remotePatterns 之外的域名会让 Next 优化超时或 SSR 失败。
 */
const CONTENT_IMAGE_FILES = [
  'app/news/NewsClient.tsx',
  'app/news/[id]/page.tsx',
  'app/cases/CasesClient.tsx',
  'app/cases/[id]/page.tsx',
] as const;

/** 这些页面的 `<Image>` 都是自闭合。非贪婪匹配停在本标签的 `/>`，不会吞到下一张图。 */
const IMAGE_TAG = /<Image\b[\s\S]*?\/>/g;

/** 本地静态资源（`src="/..."`）不是内容图。 */
function isStaticAssetImage(tag: string): boolean {
  return /\bsrc\s*=\s*["']\//.test(tag);
}

function contentImageTags(rel: string): string[] {
  const source = stripComments(readFileSync(join(PROJECT_ROOT, rel), 'utf8'));
  return [...source.matchAll(IMAGE_TAG)].map((match) => match[0]).filter((tag) => !isStaticAssetImage(tag));
}

/**
 * 把 `scan()` 的 `相对路径:行号  命中内容` 解析成 `文件 → 命中数`。
 *
 * 格式细节：路径与行号之间**一个** `:`，行号与内容之间**两个空格**（路径已把 `\` 换成 `/`）。
 * 用非贪婪 + 锚定 `:\d+  ` 提取路径，而不是 `split(':')[0]`——万一路径里带 `:` 也不会被切错。
 */
function countByFile(hits: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const hit of hits) {
    const parsed = /^(.+?):\d+ {2}/.exec(hit);
    // 正则只有一个捕获组，匹配成功即必然存在
    const rel = parsed ? parsed[1]! : hit;
    counts.set(rel, (counts.get(rel) ?? 0) + 1);
  }
  return counts;
}

describe('图片优化口径守卫（OP-67）', () => {
  it("不在 unoptimized 属性 / 字段上直接手写 startsWith('http')", () => {
    // 扫描范围含 lib/（sourceScan 默认只扫 app + components）。
    // 只跳过唯一合法实现点自身——lib/image-optimization.ts 的 isRemoteImage 内部就有
    // 合法的 src.startsWith('http')。测试文件本身不会被扫到：collectSourceFiles 已排除 *.test.ts(x)。
    const offenders = scanForOffenders(HANDWRITTEN_UNOPTIMIZED);
    // 测试文件本身不会被扫到：collectSourceFiles 已排除 *.test.ts(x)。
    expect(
      offenders,
      `远程图是否跳过优化只准走 lib/image-optimization 的单一开关（OP-67）。\n` +
        `手写判断会让 A/B 的对照组与实验组混在一起，结论失真。改用 unoptimizeImage(src)：\n` +
        offenders.join('\n'),
    ).toEqual([]);
  });

  it('开关打开：远程图确实被判为跳过优化（正向）', () => {
    // 把 UNOPTIMIZE_REMOTE_IMAGES 改成 false、或把 unoptimizeImage 写成恒 false，都会在这里变红。
    expect(UNOPTIMIZE_REMOTE_IMAGES).toBe(true);
    expect(unoptimizeImage('https://oss.example.com/a.jpg')).toBe(true);
  });

  it('不在 unoptimized 上直接调用 isRemoteImage（它会绕过单一开关）', () => {
    // 与上一条是两条不同的绕过路径：isRemoteImage 恒按"远程就跳过"，
    // 只有 unoptimizeImage 才读 UNOPTIMIZE_REMOTE_IMAGES。直接用它 = 开关对这几张图失效。
    // 实测：只守上一条时，探针写 unoptimized={isRemoteImage(src)} 会全绿。
    const offenders = scanForOffenders(DIRECT_IS_REMOTE);
    expect(
      offenders,
      'unoptimized 只准写 unoptimizeImage(src)——isRemoteImage(src) 会绕过 UNOPTIMIZE_REMOTE_IMAGES，' +
        '让 A/B 的对照组与实验组混在一起。改用 unoptimizeImage(src)（命中清单见下方数组）。',
    ).toEqual([]);
  });

  it('EXPECTED_CALL_SITES 里每个文件的调用点数恰好等于期望（少一处 / 多一处都红）', () => {
    const hits = scan(UNOPTIMIZE_CALL);
    const counts = countByFile(hits);
    const mismatches = Object.entries(EXPECTED_CALL_SITES)
      .filter(([rel, expected]) => (counts.get(rel) ?? 0) !== expected)
      .map(([rel, expected]) => `${rel}: 期望 ${expected}，实际 ${counts.get(rel) ?? 0}`);
    expect(
      mismatches,
      `按文件的 unoptimizeImage( 调用点数与 EXPECTED_CALL_SITES 不符。\n` +
        `少了 → "同一组里部分图走优化、部分没走"，A/B 差值失去意义；多了 → 说明出现了新的调用点。\n` +
        `有意重构请更新 EXPECTED_CALL_SITES。实际命中清单：\n${hits.join('\n')}`,
    ).toEqual([]);
  });

  it('新闻与案例内容图的 Image 使用 unoptimizeImage（本地装饰图除外）', () => {
    const misses: string[] = [];
    for (const rel of CONTENT_IMAGE_FILES) {
      const tags = contentImageTags(rel);
      if (tags.length === 0) {
        misses.push(`${rel}: 没有内容图 <Image>`);
        continue;
      }
      const expected = EXPECTED_CALL_SITES[rel] ?? 0;
      if (expected !== tags.length) {
        misses.push(`${rel}: EXPECTED_CALL_SITES 为 ${expected}，内容图 <Image> 有 ${tags.length} 处`);
      }
      tags.forEach((tag, index) => {
        if (!/\bunoptimized=\{unoptimizeImage\(/.test(tag)) {
          misses.push(`${rel} 第 ${index + 1} 处内容图缺少 unoptimized={unoptimizeImage(...)}`);
        }
      });
    }
    expect(
      misses,
      `新闻 / 案例内容图必须走 unoptimizeImage(src)，与首页新闻卡、产品卡同一开关。\n` +
        `本地 Hero（src="/assets/..."）保持交给 Next。缺的位置：\n${misses.join('\n')}`,
    ).toEqual([]);
  });

  it('表外文件不得出现 unoptimizeImage 调用点（新增必须登记进表）', () => {
    const hits = scan(UNOPTIMIZE_CALL);
    const counts = countByFile(hits);
    const unregistered = [...counts.keys()].filter((rel) => !(rel in EXPECTED_CALL_SITES));
    expect(
      unregistered,
      `以下文件出现 unoptimizeImage( 调用但未登记进 EXPECTED_CALL_SITES——登记它，` +
        `守卫才不会在你看不见的地方变松。实际命中清单：\n${hits.join('\n')}`,
    ).toEqual([]);
  });

  it('守卫自身有效：两种手写形态都被识别，收敛写法不被误报', () => {
    const hits = (s: string) => [...s.matchAll(HANDWRITTEN_UNOPTIMIZED)].map((m) => m[0]);

    // 两种真实形态都要抓到
    expect(hits("unoptimized={images[0].startsWith('http')}").length).toBe(1);
    expect(hits("unoptimized: (group.image || '').startsWith('http'),").length).toBe(1);
    // 跨行写法也要抓到
    expect(hits("unoptimized={\n  src.startsWith('https')\n}").length).toBe(1);
    // 收敛后的写法不该被误报
    expect(hits('unoptimized={unoptimizeImage(src)}')).toEqual([]);
    // 只是字段声明（布尔）不该被误报
    expect(hits('unoptimized: boolean;')).toEqual([]);
  });

  it('守卫自身有效：countByFile 正确解析 scan() 输出', () => {
    // 路径与行号之间一个 ':'、行号与内容之间两个空格；同名文件的多行要合并计数。
    const counts = countByFile([
      'components/home/ProductShowcase.tsx:64  unoptimizeImage(',
      'components/home/ProductShowcase.tsx:72  unoptimizeImage(',
      'components/products/ProductCard.tsx:98  unoptimizeImage(',
    ]);
    expect(counts.get('components/home/ProductShowcase.tsx')).toBe(2);
    expect(counts.get('components/products/ProductCard.tsx')).toBe(1);
  });

  it('isRemoteImage / unoptimizeImage 纯函数口径', () => {
    // 空值一律 false（ProductShowcase 的 (group.image || '') 就是为了防这一档）
    expect(unoptimizeImage(undefined)).toBe(false);
    expect(unoptimizeImage(null)).toBe(false);
    expect(unoptimizeImage('')).toBe(false);
    // 本地图 false
    expect(unoptimizeImage('/assets/images/products/x.png')).toBe(false);
    // 远程图 true
    expect(unoptimizeImage('https://oss.example.com/a.jpg')).toBe(true);
    expect(unoptimizeImage('http://oss.example.com/a.jpg')).toBe(true);

    expect(isRemoteImage(undefined)).toBe(false);
    expect(isRemoteImage(null)).toBe(false);
    expect(isRemoteImage('')).toBe(false);
    expect(isRemoteImage('/assets/images/products/x.png')).toBe(false);
    expect(isRemoteImage('http://oss.example.com/a.jpg')).toBe(true);
  });

  it('开关打开时，unoptimizeImage 与收敛前的旧写法逐字等价（不改运行时行为）', () => {
    // 这是"本次不改运行时行为"的护栏：只要开关为 true，结果必须与 isRemoteImage 完全一致。
    expect(UNOPTIMIZE_REMOTE_IMAGES).toBe(true);
    const samples = [undefined, null, '', '/assets/x.png', 'https://a/b.jpg', 'http://a/b.jpg'];
    for (const src of samples) {
      expect(unoptimizeImage(src)).toBe(isRemoteImage(src));
    }
  });
});
