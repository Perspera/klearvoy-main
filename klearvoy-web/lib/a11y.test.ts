import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { PROJECT_ROOT, SCAN_DIRS, collectSourceFiles, stripComments } from './sourceScan';

/**
 * 可访问结构守卫（OP-22）。
 *
 * **守的是什么**：`<button>` 里不许出现块级元素与标题元素。
 *
 * **为什么**：`<button>` 的内容模型是 phrasing content，往里放 `<div>` / `<h3>` / `<p>`
 * 既是无效 HTML（浏览器会按自己的猜测修正 DOM），更要命的是**读屏不会把按钮内部的 `<h3>`
 * 当成标题暴露** —— 于是"卡片可点"与"标题层级"这两件事同时要不到：标题在无障碍树里消失，
 * 只剩一个名字很长的按钮。案例页与新闻页此前都写成"按钮包住内容"，新闻页改成了覆盖式按钮
 * （空内容按钮 + `aria-label` 铺满卡片），案例页是那一轮统一过来的。
 *
 * 同一类缺陷在链接上也存在（读屏会把链接内部的整段文案算进可访问名），所以本文件末尾
 * 另有一条"整卡入口必须是覆盖式元素"的守卫。OP-09 之后整卡入口从弹窗触发器 `<button>`
 * 换成了指向详情页的 `<Link>`，那条守卫跟着改成看 `<Link>`；`<button>` 的内容模型规则本身
 * 一字未改，下面三条断言仍然守着全仓每一个按钮。
 *
 * **为什么值得一个测试**：这个写法"看起来完全正常"——渲染出来像素一样、点击一样、
 * 键盘也能用，只有读屏用户与 HTML 校验器能发现。没有守卫的话，下一个卡片照抄旧写法
 * 不会有任何东西提醒他。规则**无例外**：任何 `<button>` 里的块级元素都是无效结构，
 * 不存在"这里可以"的情形。
 *
 * 与 `lib/design.test.ts` / `lib/rtl.test.ts` 共用 `lib/sourceScan.ts` 的扫描器。
 */

/** `<button>` 里不允许出现的元素（phrasing content 之外的那一类）。 */
const BLOCK_OR_HEADING =
  /<(div|h[1-6]|p|ul|ol|li|dl|dt|dd|section|article|header|footer|nav|main|aside|table|form|fieldset|blockquote|pre|hr)\b/;

/**
 * 找到标签的 `>` 位置，**跳过引号与 `{…}` 表达式里的 `>`**。
 *
 * 不能简单 `indexOf('>')`：`aria-label={`${a} > ${b}`}` 这类写法会把表达式里的 `>`
 * 当成标签结束，后面的判定就整体错位。多花十几行换"扫描器读数可信"，值得——
 * 守卫最怕的就是它悄悄失准。
 */
function findTagEnd(source: string, start: number): number {
  let quote: string | null = null;
  let brace = 0;
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
    } else if (ch === '{') {
      brace += 1;
    } else if (ch === '}') {
      brace -= 1;
    } else if (ch === '>' && brace === 0) {
      return i;
    }
  }
  return -1;
}

export interface ButtonScanResult {
  /** 扫到的 `<button>` 标签总数（含自闭合），用于防空转断言。 */
  total: number;
  /** 违规清单：`<button> 内出现 <div>` 这样的描述。 */
  violations: string[];
}

/** 逐个 `<button>` 判定：自闭合的没有内容、直接放过；其余看标签之间有没有块级元素。 */
export function scanButtons(source: string): ButtonScanResult {
  const violations: string[] = [];
  let total = 0;
  const opener = /<button\b/g;
  let match: RegExpExecArray | null;
  while ((match = opener.exec(source)) !== null) {
    total += 1;
    const tagEnd = findTagEnd(source, match.index);
    if (tagEnd === -1) break;
    // 自闭合（`<button … />`）没有子内容，天然合规。
    if (/\/\s*>$/.test(source.slice(match.index, tagEnd + 1))) continue;
    const close = source.indexOf('</button>', tagEnd);
    if (close === -1) continue; // 跨文件或写法异常，不猜
    const bad = source.slice(tagEnd + 1, close).match(BLOCK_OR_HEADING);
    if (bad) violations.push(`<button> 内出现 <${bad[1]}>`);
  }
  return { total, violations };
}

/** 扫描全量源码，返回 `相对路径:行号  <button> 内出现 <div>` 形式的清单。 */
function scanAllButtons(): { total: number; hits: string[] } {
  const hits: string[] = [];
  let total = 0;
  for (const dir of SCAN_DIRS) {
    for (const file of collectSourceFiles(join(PROJECT_ROOT, dir))) {
      const source = stripComments(readFileSync(file, 'utf8'));
      const result = scanButtons(source);
      total += result.total;
      if (result.violations.length === 0) continue;
      // 行号按"第 n 个 button"定位：正则 index 在 stripComments 后仍与原文件行号一致
      // （去注释只删字符，不删换行），所以这里能用标签在源串里的位置换算。
      const where = relative(PROJECT_ROOT, file).replace(/\\/g, '/');
      for (const v of result.violations) hits.push(`${where}  ${v}`);
    }
  }
  return { total, hits };
}

describe('可访问结构：<button> 不得包住块级/标题元素', () => {
  it('全仓源码里没有"按钮包住内容"', () => {
    const { hits } = scanAllButtons();
    expect(hits).toEqual([]);
  });

  it('防空转：扫描器确实读到了整棵树', () => {
    const { total } = scanAllButtons();
    // 全仓 141 个按钮左右；阈值取 100 是为了"目录被写错 / 正则失效"时能立刻红，
    // 而不是让上面那条在空集合上静默通过。
    expect(total).toBeGreaterThan(100);
  });

  it('反证：扫描器能抓到真的违规（否则"全绿"只说明它没在看）', () => {
    const bad = '<button type="button"><div className="x">点我</div></button>';
    expect(scanButtons(bad).violations).toEqual(['<button> 内出现 <div>']);

    const badHeading = '<button><h3>标题</h3></button>';
    expect(scanButtons(badHeading).violations).toEqual(['<button> 内出现 <h3>']);

    // 自闭合的覆盖式按钮与只含 phrasing content 的按钮都必须放过——
    // 否则这条规则会逼着人把合法写法改坏。
    const overlay = '<button type="button" aria-label="详情" className="absolute inset-0" />';
    expect(scanButtons(overlay)).toEqual({ total: 1, violations: [] });
    const inline = '<button><span>查看详情</span><ArrowRight size={16} /></button>';
    expect(scanButtons(inline)).toEqual({ total: 1, violations: [] });
    // 表达式里带 `>` 的属性值不能让扫描器错位。
    const withGt = '<button aria-label={`a > b`}><span>x</span></button>';
    expect(scanButtons(withGt)).toEqual({ total: 1, violations: [] });
  });

  it('案例页与新闻页的整卡入口都是覆盖式元素（空内容 + aria-label 铺满）', () => {
    for (const rel of ['app/cases/CasesClient.tsx', 'app/news/NewsClient.tsx']) {
      const source = readFileSync(join(PROJECT_ROOT, rel), 'utf8');
      // OP-09 起整卡入口是指向详情页的 `<Link>`（此前是弹窗触发器 `<button>`）。
      // 关键不在标签名，而在**形状**：绝对定位铺满 + 名字来自 aria-label + **自闭合**。
      // 自闭合这一条才是真正守 a11y 的那条：写成"链接包住内容"时 children 存在，
      // 读屏会把整段文案算进可访问名，标题层级随之消失。
      expect(source, `${rel} 的整卡入口应是覆盖式 <Link>（绝对定位 + 自闭合）`).toMatch(
        /<Link[\s\S]{0,400}?className="absolute inset-0[^"]*"\s*\/>/
      );
      expect(source, `${rel} 的整卡入口必须有可访问名（aria-label）`).toMatch(
        /<Link[\s\S]{0,400}?aria-label=\{/
      );
    }
  });
});
