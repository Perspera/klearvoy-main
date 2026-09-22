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
 *
 * **块注释必须"保留换行"**：把块注释（含 JSX 里用花括号包起来的那种）替换成**等量的换行**，
 * 而不是直接删空——否则多行注释被压成一行，`scan()` 之后按 `\n` 数的行号会整体前移，
 * 守卫报出的位置指向错误的行（文件对、行号错，使用者就不再信任它）。
 * 整行 `//` 的替换天然保留换行（`$` 在 `m` 模式下匹配行尾、不吞换行），语义不变。
 */
export function stripComments(source: string): string {
  return source
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, blankKeepingNewlines)
    .replace(/\/\*[\s\S]*?\*\//g, blankKeepingNewlines)
    .replace(/^[ \t]*\/\/.*$/gm, '');
}

/** 把一段注释替换成与它换行数相同的 `\n`，让后续行号不因删注释而前移。 */
function blankKeepingNewlines(comment: string): string {
  return '\n'.repeat((comment.match(/\n/g) ?? []).length);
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

/**
 * 返回 `相对路径:行号  命中内容` 形式的违规清单，方便直接贴进失败信息。
 *
 * `optionsOrSkip` 向后兼容旧签名（第二个参数是 token 级跳过函数）；
 * 需要换扫描目录或按文件跳过时传 `ScanOptions`。
 */
export interface ScanOptions {
  /** 要扫描的目录（相对 PROJECT_ROOT）。缺省 = SCAN_DIRS。 */
  dirs?: string[];
  /** 返回 true 表示跳过该文件（相对 PROJECT_ROOT、已把 `\` 换成 `/`）。 */
  skipFile?: (relPath: string) => boolean;
  /** token 级跳过（等价于旧版第二个函数参数）。 */
  skip?: (token: string) => boolean;
}

export function scan(
  matcher: RegExp,
  optionsOrSkip?: ScanOptions | ((token: string) => boolean),
): string[] {
  const options: ScanOptions = typeof optionsOrSkip === 'function' ? { skip: optionsOrSkip } : (optionsOrSkip ?? {});
  const dirs = options.dirs ?? SCAN_DIRS;
  const hits: string[] = [];
  for (const dir of dirs) {
    for (const file of collectSourceFiles(join(PROJECT_ROOT, dir))) {
      const relPath = relative(PROJECT_ROOT, file).replace(/\\/g, '/');
      if (options.skipFile?.(relPath)) continue;
      const source = stripComments(readFileSync(file, 'utf8'));
      for (const match of source.matchAll(matcher)) {
        if (options.skip?.(match[0])) continue;
        const line = source.slice(0, match.index).split('\n').length;
        hits.push(`${relPath}:${line}  ${match[0]}`);
      }
    }
  }
  return hits;
}
