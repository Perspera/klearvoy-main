import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PROJECT_ROOT, collectSourceFiles, scan } from './sourceScan';

/**
 * 图标口径守卫。
 *
 * **守的是什么**：全站图标只有一个来源 `components/icons/`。
 *
 * **为什么值得一个测试**：改之前全站有 108 处手写 `<svg>`，其中 **38 个形状被复制了 86 次**
 * （一支 CTA 箭头写了 11 份、关闭叉 8 份）。复制粘贴的代价不是啰嗦，而是**漏改**：
 * 每份都得自己记得加 `rtl:rotate-180`，实测下来后台有 5 处漏了——阿语/希伯来语下箭头指反。
 * 这类缺陷 `lib/rtl.test.ts` 抓不到（它管的是物理**类名**，不管"这个图标该不该镜像"）。
 * 收敛成组件后镜像内置，漏改从"记性问题"变成"结构上不可能"；
 * 这个测试负责不让它再退化回手写。
 *
 * **规则无例外**：非图标的手写 `<svg>`（语言旗帜 `0 0 30 20`、播放键与进度环 `0 0 20 20`、
 * 多路径图形、无 viewBox 的进度环）都不满足"单路径 + `0 0 24 24`"，天然不在管辖范围内，
 * 所以**不需要白名单**——白名单一旦开始加，规则就开始腐烂。
 */

/** 图标模块自身：唯一允许出现图标 `<svg>` 的地方。 */
const ICON_MODULE = join(PROJECT_ROOT, 'components', 'icons');

const SVG_BLOCK = /<svg\b([^>]*?)>([\s\S]*?)<\/svg>/g;
const PATH_TAG = /<path\b[^>]*?\bd="[^"]+"/g;

function stripComments(source: string): string {
  return source
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^[ \t]*\/\/.*$/gm, '');
}

/** 收集"看起来就是个图标"的内联 svg：单路径 + `viewBox="0 0 24 24"`。 */
function inlineIconSvgs(): string[] {
  const hits: string[] = [];
  for (const dir of ['app', 'components']) {
    for (const file of collectSourceFiles(join(PROJECT_ROOT, dir))) {
      if (file.startsWith(ICON_MODULE)) continue;
      const source = stripComments(readFileSync(file, 'utf8'));
      for (const m of source.matchAll(SVG_BLOCK)) {
        const attrs = m[1];
        if (!/viewBox="0 0 24 24"/.test(attrs)) continue;
        const paths = m[2].match(PATH_TAG);
        if (!paths || paths.length !== 1) continue;
        const line = source.slice(0, m.index).split('\n').length;
        hits.push(`${file.slice(PROJECT_ROOT.length + 1).replace(/\\/g, '/')}:${line}`);
      }
    }
  }
  return hits;
}

describe('图标口径（单一来源守卫）', () => {
  it('页面/组件里不再手写图标（一律走 components/icons）', () => {
    const offenders = inlineIconSvgs();
    expect(
      offenders,
      `图标必须来自 components/icons：手写一份就等于多一处"要记得加 rtl:rotate-180"的地方，` +
        `实测漏改已经发生过 5 次。需要新图标就往 components/icons/index.tsx 里加一个组件：\n` +
        offenders.join('\n'),
    ).toEqual([]);
  });

  it('守卫自身有效：扫描器确实读到了源码（防空转通过）', () => {
    // 上面那条"零违规"有两种可能：真的没有手写图标，或扫描器没读到文件。
    // 用一个必然存在的类名反证扫描器在工作。
    const sanity = scan(/viewBox="0 0 24 24"/g);
    expect(sanity.length).toBeGreaterThan(0);
  });

  it('守卫自身有效：图标模块里的 svg 不被误判为违规', () => {
    // 模块自己当然有图标 svg；上一条规则必须把它排除，否则规则一上线就红。
    const moduleFiles = collectSourceFiles(ICON_MODULE);
    expect(moduleFiles.length).toBeGreaterThan(0);
    const offenders = inlineIconSvgs();
    expect(offenders.filter(o => o.includes('components/icons/'))).toEqual([]);
  });
});
