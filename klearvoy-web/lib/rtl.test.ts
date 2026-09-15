import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 方向类口径守卫（OP-29 二阶段）。
 *
 * **守的是什么**：全仓的方向类一律用逻辑属性——`ml/mr`→`ms/me`、`pl/pr`→`ps/pe`、
 * `left/right`→`start/end`、`text-left/text-right`→`text-start/text-end`、
 * `border-l/border-r`→`border-s/border-e`，内联样式同理（`borderRight`→`borderInlineEnd`）。
 *
 * **为什么值得一个测试**：物理类在 LTR 下看不出任何问题，只在阿语/希伯来语访客那里镜像错位。
 * 而 `ar`/`he` 两个翻译包早已就绪、根布局也按 cookie 设了 `dir`——也就是说这类回归**不会**
 * 在开发或评审时被任何人肉眼发现，只会在 RTL 用户那里静默错位。一次性换掉 57 处物理类
 * 只要十几分钟，但下一次有人顺手写 `ml-2` 时没有任何东西会提醒他。这个测试就是那个提醒。
 *
 * **例外必须在这里登记**（`ALLOWED_CLASSES`），并写清为什么它该保持物理。
 */

const PROJECT_ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const SCAN_DIRS = ['app', 'components'];

/**
 * 物理方向工具类。
 *
 * 三个细节，少一个都会漏报或误报：
 * ① **长前缀与短前缀必须分两支**：`text-left` / `border-r` / `rounded-l` 后面可以**没有**数值
 *    （`text-left` 就是个完整类名），而 `left` / `ml` 这类短前缀必须跟 `-` 才算类名——
 *    否则英文单词 left、right 全会被误判。写成一支时，`text-left` 会因为没有后缀而整体
 *    匹配失败，于是从中间的 `-left` 处退回去匹配，报出一个不存在的类名。
 * ② 长前缀支要加 `(?![\w-])`，否则 `rounded-lg` 会被当成 `rounded-l`（lg 极常用，误报会
 *    逼着人把守卫关掉）。
 * ③ 值部分用 `+`（至少一个字符），避免把 `rounded-l-` 这种残句算成类名。
 */
const PHYSICAL_CLASS =
  /\b(?:(?:text-left|text-right|rounded-tl|rounded-tr|rounded-bl|rounded-br|rounded-l|rounded-r|border-l|border-r)(?:-[A-Za-z0-9.[\]%/-]+)?(?![\w-])|(?:ml|mr|pl|pr|left|right)-[A-Za-z0-9.[\]%/-]+)/g;

/** 内联样式里的物理方向属性（React 的 camelCase 写法）。 */
const PHYSICAL_STYLE = /\b(?:marginLeft|marginRight|paddingLeft|paddingRight|borderLeft|borderRight|borderLeftWidth|borderRightWidth)\b/g;

/**
 * 唯一的例外：`left-1/2` + `-translate-x-1/2` 是**物理居中**，LTR/RTL 下都居中。
 * 换成 `start-1/2` 后 RTL 会先 `right: 50%` 再左移自身宽度，偏掉半个元素宽。
 * 位置：`components/admin/ProductForm.tsx` 的「主图」徽章。
 */
const ALLOWED_CLASSES = new Set(['left-1/2']);

/**
 * 去掉注释再扫描：文档里会**用文字提到**这些类名（例如解释某处为何保持物理），
 * 那不是在写代码，不该被判违规。
 *
 * 只去块注释与整行 `//`，**不**去行内的 `//`——仓里有 27 行含 `https://` 的代码，
 * 按 `//` 截断会把那些行后面的真实类名一起吞掉，反而让守卫漏报。
 */
function stripComments(source: string): string {
  return source
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^[ \t]*\/\/.*$/gm, '');
}

function collectSourceFiles(dir: string): string[] {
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

function scan(matcher: RegExp, skip?: (token: string) => boolean): string[] {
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

describe('方向类口径（RTL 守卫）', () => {
  it('源码里不出现物理方向工具类', () => {
    const offenders = scan(PHYSICAL_CLASS, token => ALLOWED_CLASSES.has(token));
    expect(
      offenders,
      `发现物理方向工具类，请改用逻辑属性（ml→ms / mr→me / pl→ps / pr→pe / left→start / ` +
        `right→end / text-left→text-start / border-l→border-s）。` +
        `确需保持物理的，在 ALLOWED_CLASSES 登记并写明理由：\n${offenders.join('\n')}`,
    ).toEqual([]);
  });

  it('内联样式里不出现物理方向属性', () => {
    const offenders = scan(PHYSICAL_STYLE);
    expect(
      offenders,
      `内联样式请改用逻辑属性（borderRight→borderInlineEnd / marginLeft→marginInlineStart…）：\n` +
        offenders.join('\n'),
    ).toEqual([]);
  });

  it('守卫自身有效：物理类被识别，逻辑类不被误报', () => {
    const tokens = (s: string) => [...s.matchAll(PHYSICAL_CLASS)].map(m => m[0]);

    expect(tokens('ml-2 pl-4 left-0 text-left right-3 border-r rounded-l')).toEqual([
      'ml-2',
      'pl-4',
      'left-0',
      'text-left',
      'right-3',
      'border-r',
      'rounded-l',
    ]);
    expect(tokens('-ml-1 -left-4 border-l-2 text-right')).toEqual(['ml-1', 'left-4', 'border-l-2', 'text-right']);
    expect(tokens('ms-2 me-1 ps-4 pe-2 start-0 end-3 text-start text-end border-s-2 rounded-s')).toEqual([]);
    // 词内出现不算：copyright- 里的 right 前面是字母，没有词边界
    expect(tokens('copyright-notice')).toEqual([]);
    // `rounded-lg` 不能被当成 `rounded-l`（lg 极常用，误报会逼着人把守卫关掉）；
    // 但 `rounded-r-xl` 确实是物理类（实测生成 border-top-right-radius），必须报出来。
    expect(tokens('rounded-lg rounded-full border-t border-b')).toEqual([]);
    expect(tokens('rounded-r-xl rounded-tl-md')).toEqual(['rounded-r-xl', 'rounded-tl-md']);
    // 英文单词 left / right 本身不是类名
    expect(tokens('align left and right edges')).toEqual([]);
  });

  it('守卫自身有效：注释里的类名不算违规', () => {
    expect(stripComments('{/* 这里刻意用 left-1/2 而不是 start-1/2 */}')).not.toContain('left-1/2');
    expect(stripComments('  // 别写 ml-2\nconst a = 1;')).not.toContain('ml-2');
    // 行内 // 不能截断——否则 https:// 之后的真实类名会被吞掉，守卫漏报
    expect(stripComments('const u = "https://x.dev"; className="ml-2"')).toContain('ml-2');
  });
});
