import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 源码口径守卫的共用扫描器（`lib/rtl.test.ts` 与 `lib/design.test.ts` 都用它）。
 *
 * 为什么抽出来：`stripComments` 里踩过的坑（见下）不是"看一遍就懂"的那种，
 * 一旦抄成两份，下次只会修其中一份——守卫本身悄悄失准，比没有守卫更糟。
 *
 * 本文件只被测试引用，不进任何页面 bundle。
 */

export const PROJECT_ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');

/** 只扫用户可见的产品代码；`lib/` 自身不放样式类，`i18n/` 是纯文案。 */
export const SCAN_DIRS = ['app', 'components'];

/**
 * 去掉注释再扫描：文档里会**用文字提到**这些类名（例如解释某处为何保持物理方向），
 * 那不是在写代码，不该被判违规。
 *
 * 只去块注释与整行 `//`，**不**去行内的 `//`——仓里有 27 行含 `https://` 的代码，
 * 按 `//` 截断会把那些行后面的真实类名一起吞掉，反而让守卫漏报。
 */
export function stripComments(source: string): string {
  return source
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^[ \t]*\/\/.*$/gm, '');
}

export function collectSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(full));
    } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

/** 返回 `相对路径:行号  命中内容` 形式的违规清单，方便直接贴进失败信息。 */
export function scan(matcher: RegExp, skip?: (token: string) => boolean): string[] {
  const hits: string[] = [];
  for (const dir of SCAN_DIRS) {
    for (const file of collectSourceFiles(join(PROJECT_ROOT, dir))) {
      const source = stripComments(readFileSync(file, 'utf8'));
      for (const match of source.matchAll(matcher)) {
        if (skip?.(match[0])) continue;
        const line = source.slice(0, match.index).split('\n').length;
        hits.push(`${relative(PROJECT_ROOT, file).replace(/\\/g, '/')}:${line}  ${match[0]}`);
      }
    }
  }
  return hits;
}
