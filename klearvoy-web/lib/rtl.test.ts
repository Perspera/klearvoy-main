import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PROJECT_ROOT, stripComments, scan } from './sourceScan';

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
 *
 * 去注释 / 遍历源码的扫描器已抽到 `lib/sourceScan.ts`（与设计口径守卫共用）。
 */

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
    //
    // ⚠️ `rounded-lg` 现在**全仓已不再使用**（E 组设计统一批把圆角收敛为 2xl + full），
    // 但这里必须继续留着它：它才是真正走到 `(?![\w-])` 那条分支的样本 ——
    // `rounded-2xl` 在 `rounded-` 之后是 `2`，根本匹配不上 `rounded-l` 前缀，
    // 删掉 `rounded-lg` 等于把"长前缀不误报"的防线悄悄拆掉（守卫照样全绿）。
    expect(tokens('rounded-lg rounded-2xl rounded-full border-t border-b')).toEqual([]);
    expect(tokens('rounded-r-xl rounded-tl-md')).toEqual(['rounded-r-xl', 'rounded-tl-md']);
    // 英文单词 left / right 本身不是类名
    expect(tokens('align left and right edges')).toEqual([]);
  });

  const read = (rel: string) => readFileSync(join(PROJECT_ROOT, rel), 'utf8');

  it('页头渐变随 dir 镜像，导航在 lg 横铺且不用 space-x', () => {
    const headers = [
      'app/HomeClient.tsx',
      'app/about/AboutClient.tsx',
      'app/products/ProductsClient.tsx',
      'app/cases/CasesClient.tsx',
      'app/news/NewsClient.tsx',
      'app/contact/ContactClient.tsx',
      'app/download/DownloadClient.tsx',
    ];
    const missing = headers.filter((file) => !read(file).includes('rtl:bg-gradient-to-l'));
    expect(missing, `页头遮罩仍是物理 to-r，RTL 下白字会落到亮部：\n${missing.join('\n')}`).toEqual([]);

    const nav = read('components/layout/Navbar.tsx');
    expect(nav).toContain('hidden lg:flex');
    expect(nav).not.toMatch(/hidden md:flex/);
    expect(nav).not.toMatch(/space-x-/);
    expect(nav).toContain('lg:hidden');

    const home = read('app/HomeClient.tsx');
    expect(home).toContain('sm:flex-wrap');
    expect(home).toMatch(/flex flex-wrap gap-3 mt-6/);
  });

  it('守卫自身有效：注释里的类名不算违规', () => {
    expect(stripComments('{/* 这里刻意用 left-1/2 而不是 start-1/2 */}')).not.toContain('left-1/2');
    expect(stripComments('  // 别写 ml-2\nconst a = 1;')).not.toContain('ml-2');
    // 行内 // 不能截断——否则 https:// 之后的真实类名会被吞掉，守卫漏报
    expect(stripComments('const u = "https://x.dev"; className="ml-2"')).toContain('ml-2');
  });
});
