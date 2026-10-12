import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PROJECT_ROOT, collectSourceFiles, scan } from './sourceScan';

/**
 * 图标口径守卫。
 *
 * **守的是什么**：全站图标只有一个来源 `components/icons/`（内部包装 Phosphor）。
 *
 * **为什么值得一个测试**：改之前全站有 108 处手写 `<svg>`，其中 **38 个形状被复制了 86 次**
 * （一支 CTA 箭头写了 11 份、关闭叉 8 份）。复制粘贴的代价不是啰嗦，而是**漏改**：
 * 每份都得自己记得加 `rtl:rotate-180`，实测下来后台有 5 处漏了——阿语/希伯来语下箭头指反。
 * 这类缺陷 `lib/rtl.test.ts` 抓不到（它管的是物理**类名**，不管"这个图标该不该镜像"）。
 * 收敛成组件后镜像内置，漏改从"记性问题"变成"结构上不可能"；
 * 这个测试负责不让它再退化回手写。
 *
 * **规则无例外**：判据是 `viewBox="0 0 24 24"`（那套手写图标的特征）。
 * 非图标的手写 `<svg>`——语言旗帜 `0 0 30 20`、播放键与进度环 `0 0 20 20`、
 * `FileUpload` 里那个连 viewBox 都没有的进度环——天然不满足，所以**不需要白名单**：
 * 白名单一旦开始加，规则就开始腐烂。
 * （迁到 Phosphor 后 `viewBox` 变成 `0 0 256 256`，图标模块自己也不含任何内联 svg，
 * 所以这条规则连例外都不需要。）
 */

const SVG_BLOCK = /<svg\b([^>]*?)>([\s\S]*?)<\/svg>/g;

function stripComments(source: string): string {
  return source
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^[ \t]*\/\/.*$/gm, '');
}

/** 收集内联的图标 svg：`viewBox="0 0 24 24"` 的 `<svg>`。 */
function inlineIconSvgs(): string[] {
  const hits: string[] = [];
  for (const dir of ['app', 'components']) {
    for (const file of collectSourceFiles(join(PROJECT_ROOT, dir))) {
      const source = stripComments(readFileSync(file, 'utf8'));
      for (const m of source.matchAll(SVG_BLOCK)) {
        // matchAll 的每一项都是匹配成功的结果，且 SVG_BLOCK 只有一个捕获组
        if (!/viewBox="0 0 24 24"/.test(m[1]!)) continue;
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
    // 用必然存在的 `<svg>`（语言旗帜、进度环）反证扫描器在工作——
    // 注意不能再用 `viewBox="0 0 24 24"` 做探针，那个模式现在已经一个都不剩了。
    const sanity = scan(/<svg/g);
    expect(sanity.length).toBeGreaterThan(0);
  });

  it('守卫自身有效：非图标的手写 svg 不被误判', () => {
    // 语言旗帜（30×20）、播放键/进度环（20×20）、FileUpload 里那个没有 viewBox 的进度环
    // 都不是图标，规则天然不覆盖它们——所以这条规则**不需要白名单**。
    const offenders = inlineIconSvgs();
    expect(offenders.filter(o => o.includes('LanguageSwitcher'))).toEqual([]);
    expect(offenders.filter(o => o.includes('FileUpload'))).toEqual([]);
  });
});
