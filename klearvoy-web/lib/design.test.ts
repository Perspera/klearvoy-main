import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { PROJECT_ROOT, SCAN_DIRS, collectSourceFiles, scan, stripComments } from './sourceScan';
import { BADGE_STYLE, CELADON_INK, RADIUS, SPACING, TYPE_SCALE } from './design';

/**
 * 设计口径守卫（E 组设计统一批，2026-09-16）。
 *
 * **守的是什么**：全站只有一条灰阶色带（zinc）、只有两档圆角（full / 2xl）、
 * 只有一种图标字重（在 components/icons 内统一决定，调用点不得自传 weight）、只有一种标题字重（600）、
 * 以及青瓷填充上不出现 zinc-900（对比度不达标）、删了 outline 必须给焦点环
 * （非后台）/ 后台一律不许删 outline（焦点环由一条作用域规则统一提供）。
 *
 * **为什么值得一个测试**：这批统一改了 200 多处类名，而"改完"和"守住"是两件事。
 * 混用是逐个文件累积出来的——每次单看一个文件都合理（`bg-gray-900` 和 `bg-zinc-900`
 * 差 1.0:1 的亮度，肉眼几乎分不出），只有跨页面并排看才发现页脚单独"发蓝"。
 * 没有守卫的话，下一个新页面里写一句 `text-gray-300` 不会有任何东西提醒他，
 * 而下一次全量清扫可能是一年后。
 *
 * **例外必须在下面登记**，并写清为什么。
 *
 * 与 `lib/rtl.test.ts` 共用 `lib/sourceScan.ts` 的扫描器（去注释 / 遍历源码），
 * 免得那两个坑（行内 `//` 不能截断、长前缀要单独一支）要修两遍。
 */

/** 冷灰 Tailwind 默认灰（偏蓝）。全站灰阶统一 zinc。 */
const COLD_GRAY = /\bgray-\d{2,3}\b/g;

/**
 * 非档位圆角。
 *
 * 档位只有 `rounded-full`（胶囊/圆形/徽章）与 `rounded-2xl`（容器与控件）两个。
 * `rounded-l` / `rounded-t` 这类**方向性**圆角不在这里管——它们是 RTL 守卫的职责。
 */
const OFF_TIER_RADIUS = /\brounded-(?:xl|lg|sm|md|3xl|none)\b(?![\w-])|\brounded\b(?![-=])/g;

/** 视口单位：`min-h-screen`（100vh）在移动端浏览器里会被地址栏遮住底部，用 `min-h-dvh`。 */
const SCREEN_UNIT = /\bmin-h-screen\b/g;

/**
 * 图标字重档位在 `components/icons` 里统一决定，调用点不得自己传 `weight`。
 *
 * 这条规则是迁到 Phosphor 之后才成立的：Phosphor **没有 `strokeWidth`**，笔画粗细由
 * `weight`（thin/light/regular/bold/fill/duotone）决定，所以旧的"笔触统一 2"规则
 * 已经无处生效——留着只会让人以为它还在管着什么。档位换成"字重"后，真正要防的是
 * 调用点各自传 weight 把档位打散（那等于回到 86 个各自为政的决定）。
 *
 * 只匹配 JSX 的 `weight="…"` / `weight={…}`；图标模块内部用的是对象字面量
 * `weight: WEIGHT`（冒号），天然不匹配，所以**无需例外**。
 */
const WEIGHT_AT_CALLSITE = /\bweight=["{]/g;

/** 已删除的 token / 类名，写出来就是漂移。 */
const DEAD_TOKENS = /\b(?:accent-dark|font-heading)\b/g;

/**
 * 青紫渐变残留（早期脚手架期的"第三套配色"，OP-40）。
 *
 * 这套 `linear-gradient(135deg, #06d6f0, #a855f7)` 是 2026-06 引入后台深色主题时带进来的，
 * 与全站主色冲突：主 CTA 是 Ink（`.btn-primary` 的 `var(--ink)`），
 * 而白字落在这套渐变上**对比度不达标**——
 * 青端 **1.77:1**、渐变中点 3.28:1、紫端 **3.96:1**（AA 文本需 4.5:1，青端连非文本 3:1 都够不着），
 * 换成 `#18181b` 是 **17.72:1**。`error.tsx` 那处已于 2026-09-14 换掉，后台四处 + 一个死导出本轮清掉。
 *
 * **只禁字面量，不禁 token**：`--admin-cyan` / `--admin-purple` 是后台调色板里的合法取值
 * （`admin/users` 用它们区分 ADMIN / USER 角色色），禁 token 会误伤。
 */
const GRADIENT_RESIDUE = /#(?:06d6f0|a855f7)\b/gi;
/**
 * 青瓷填充 + 深色字。
 *
 * `--accent` 已从黄铜换成 `#4F7F72`。白字落在上面约 **4.55:1**（过 AA）；
 * zinc-900（`#18181B`）落在上面只有 **3.89:1**，文本 AA 过不了。
 * 主操作不要用这层填充，走 Ink（`.btn-primary` / `bg-ink`）。
 * 按行匹配：同一行里同时出现 `bg-accent` 与 `text-zinc-900` 即报（含 hover）。
 */
const ACCENT_FILL_DARK_TEXT = /[^\n]*(?:bg-accent[^\n]*text-zinc-900|text-zinc-900[^\n]*bg-accent)[^\n]*/g;

/** 品牌主色不得退回黄铜，也不得再写一套蓝色主色字面量。 */
const RETIRED_BRAND_HEX = /#(?:C4A484|2563eb|fca5a5|f87171|111118|ef4444)\b/gi;

/**
 * 语义色必须走 token，不得写 Tailwind 的 amber / emerald / red 字面量。
 *
 * `globals.css` 定义了成对的语义色 token（--warning/--warning-soft、--success/--success-soft、
 * --danger/--danger-soft），后台 `.admin-dark` 又各自重声明了一套。写 `bg-amber-50` 这类
 * 字面量会同时丢掉两件事：① 前后台主题跟着切换的能力；② 换语义色时"改 3 个变量"的收敛点。
 * 2026-11-17 收口时全站 18 处（8 个文件）仍是字面量，色阶（amber-50 #FFFBEB）与 token
 * （--warning-soft #FEF0C7）肉眼可见地不同——同一站的提示/成功/错误底色深浅不一。
 *
 * 只匹配 `-(?:bg|text|border)-` 类名里的字面量段，不匹配注释（scan 已 stripComments），
 * 也不匹配 `var(--warning)` 这类 token 引用。`text-red-*` 用 `(bg|text|border)` 前缀收窄，
 * 避免误伤 `red` 出现在普通文案变量里。
 */
const SEMANTIC_COLOR_LITERAL = /\b(?:bg|text|border)-(?:amber|emerald|red)-\d{2,3}\b/g;

/** 内联 CTA 渐变（135deg，与 .cta-band 的 120deg 不一致）。 */
const INLINE_CTA_GRADIENT = /from-ink\s+via-ink-soft\s+to-accent-deep/g;
const CTA_BAND_USAGE = /<CtaBand\b/g;
/** 7 个页面在用 CtaBand；少于 6 说明被大量改回内联，守卫要拦。 */
const MIN_CTA_BAND_USAGES = 6;

/**
 * `focus:outline-none` 必须配焦点环。
 *
 * 写 `focus:outline-none` 是一句**主动声明**——"我要接管焦点样式"。只写这一句、
 * 不给替代，等于把键盘用户唯一的焦点指示抹掉（WCAG 2.4.7）；对可见的按钮来说，
 * 效果就是"Tab 过去之后不知道焦点在哪"。OP-10 的导航栏汉堡按钮就是这么漏的
 * （`.btn-*` 三档都内置了 focus-visible 环，但手写 className 的地方不受它保护）。
 *
 * **为什么按整个 className 值判、而不是按行**：className 可能是模板字符串
 * （`focus:outline-none ${cond ? 'focus:ring-2' : ''}`），条件分支会落到不同行。
 * 按行判会放过"ring 写在下一行"的写法。这里把 `className=` 后面的表达式原文抽出来
 * （字符串字面量 + 括号配平），只要里面出现过 focus ring 就算数。
 *
 * 只认 `focus:ring-*` / `focus-visible:ring-*`：只在 hover 时出现的环不算焦点指示。
 */
const OUTLINE_NONE = /focus(-visible)?:outline-none/;
const FOCUS_RING = /focus(-visible)?:ring(?!-offset)/;

/**
 * 焦点指示色不得比 `zinc-500` 浅。
 *
 * 实测（无头浏览器逐像素采样，对白底）：
 * `zinc-50` #FAFAFA = **1.04:1**、`zinc-200` #E4E4E7 = 1.21:1、
 * `zinc-300` #D4D4D8 = **1.41:1**、`zinc-400` #A1A1AA = **2.56:1** —— 全部低于
 * WCAG 非文本 3:1；`zinc-500` #71717A 是第一个达标的（**4.83:1**），门槛定在这里。
 *
 * 这不是审美偏好：公开页 17 个表单控件的焦点指示原本全部低于 3:1，其中
 * login/register 用的正是 `border-zinc-300 ring-2 ring-zinc-50`（1.41:1），
 * contact/download 用 `focus:border-zinc-400`（2.51–2.62:1）。
 *
 * 只匹配**带 focus 前缀**的 ring/border：`ring-red-50` 那种不带前缀的错误态着色
 * 不在这条规则管辖内（它由 `errors[...]` 三元决定，不是焦点指示）。
 */
const TOO_LIGHT_FOCUS = /focus(-visible)?:(?:ring|border)-(?:zinc-)?(?:50|100|200|300|400)\b/g;

/** 正文 / 图标色的 `text-zinc-400`（`placeholder:text-zinc-400` 这类带变体前缀的也算）。 */
const ZINC_400_TEXT = /\btext-zinc-400\b/g;

/**
 * 浅底类名：`bg-white` / `bg-zinc-50`。
 * `(?![\w/])` 是为了排除 `bg-white/10`（半透明白，落在深底上仍是深色）与 `bg-zinc-500`。
 */
const LIGHT_BG = /\bbg-(?:white|zinc-50)(?![\w/])/;

/**
 * `g` 正则有 `lastIndex` 状态，反复 `.test()` 会**漏判**——统一用 `.match()`（它会重置 lastIndex）。
 */
const contains = (re: RegExp, source: string): boolean => source.match(re) !== null;

/**
 * 一个 `className` 表达式是否"浅底 + `text-zinc-400`"。
 *
 * ⚠️ 判的是**整个 `className=` 表达式**（见下面的 `classNameExpressions`），**不是按行**——
 * 模板字符串与条件分支会跨行，按行扫会把"`bg-white` 写一行、`text-zinc-400` 写下一行"这种放过。
 */
function isLightBgWithZinc400(expr: string): boolean {
  return contains(LIGHT_BG, expr) && contains(ZINC_400_TEXT, expr);
}

/**
 * 「浅底不用 zinc-400」的登记表（口径见 `CODE_WIKI.md` 设计系统**反模式清单**）。
 *
 * 这条口径此前**只有文档、没有机器守卫**——名字听着像管"浅色"的 `TOO_LIGHT_FOCUS` 管不到它
 * （那条正则强制要求 `focus:` / `focus-visible:` 前缀，只管焦点环与焦点边框）。代价是实测过的：
 * 2026-09-15 手工改过 11 处（v2.15），2026-09-22 又在 `/products` 搜索框上漏了 2 处
 * （图标与 placeholder 都压在 `bg-white` 输入框上，只有 2.56:1）。**靠人记的口径会持续漏。**
 *
 * 静态判断"底色深浅"做不到，所以用**登记制**：`text-zinc-400` 只允许出现在下面列出的文件里，
 * 且每个文件的实际出现次数必须与登记值**完全相等**。新增一处 → 红，逼你二选一：
 * 要么按浅底改成 `text-zinc-500`，要么把该文件登记进来、并在 `why` 里写明底色为什么是深的。
 * 用"相等"而不是"不超过"：少了一处也要回来同步，否则这份清单会慢慢变成假的。
 */
const ZINC_400_ON_DARK_BG: Record<string, { count: number; why: string }> = {
  'app/HomeClient.tsx': {
    count: 3,
    why: 'hero 是深色；工厂视频区块是 bg-zinc-950',
  },
  'app/about/AboutClient.tsx': {
    count: 2,
    why: 'hero 是深色（DARK_HERO_ROUTES 含 /about），eyebrow 与副标题都在深底上',
  },
  'app/download/DownloadClient.tsx': {
    count: 1,
    why: 'hero 是深色（DARK_HERO_ROUTES 含 /download）',
  },
  'components/EmailCaptureModal.tsx': {
    count: 1,
    why: '落在 bg-zinc-900 的弹窗头部内（该处注释已写明 6.6:1）',
  },
  'components/layout/Footer.tsx': {
    count: 8,
    why: '页脚根容器是 bg-ink text-white；空栏目的案例/新闻用 caption 降权，仍在深底上',
  },
  'components/layout/Navbar.tsx': {
    count: 2,
    why: 'solid 态底色是 bg-ink；另一处在移动菜单里',
  },
};

/** 把 `scan()` 的 `路径:行号  命中` 汇总成 `路径 -> 次数`。 */
function countByFile(hits: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const hit of hits) {
    const file = hit.slice(0, hit.indexOf(':'));
    out[file] = (out[file] ?? 0) + 1;
  }
  return out;
}

/**
 * 抽出源码里所有 `className=` 后面的表达式原文，并记下它在源码里的起始下标。
 *
 * 支持两种形态：`className="…"`（引号串）与 `className={…}`（按花括号配平取整块）。
 * 取不到的（例如 `className={someVar}` 变量间接引用）只拿到变量名，不匹配即跳过——
 * 这是有意为之：静态扫不到的东西不该**假装**扫到了。
 *
 * **为什么带 `index` 而不是让调用方 `source.indexOf(expr)`**：同一个表达式原文可能在文件里
 * 出现多次，`indexOf` 永远给第一处的行号，报错会指错地方。
 */
function classNameExpressions(source: string): Array<{ expr: string; index: number }> {
  const out: Array<{ expr: string; index: number }> = [];
  const re = /className=(\{|"|'|`)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source))) {
    const open = m[1];
    const start = re.lastIndex;
    if (open === '"' || open === "'") {
      const end = source.indexOf(open, start);
      out.push({ expr: end === -1 ? source.slice(start) : source.slice(start, end), index: start });
      continue;
    }
    // `{…}`：按花括号配平（模板字符串里的 `${}` 也是花括号，配平天然处理）
    let depth = 1;
    let i = start;
    while (i < source.length && depth > 0) {
      if (source[i] === '{') depth++;
      else if (source[i] === '}') depth--;
      i++;
    }
    out.push({ expr: source.slice(start, i - 1), index: start });
  }
  return out;
}

/** 扫出"删了 outline 又没给焦点环"的位置。 */
function focusRingOffenders(): string[] {
  const hits: string[] = [];
  for (const dir of SCAN_DIRS) {
    for (const file of collectSourceFiles(join(PROJECT_ROOT, dir))) {
      const source = stripComments(readFileSync(file, 'utf8'));
      for (const { expr, index } of classNameExpressions(source)) {
        if (!OUTLINE_NONE.test(expr)) continue;
        if (FOCUS_RING.test(expr)) continue;
        const line = source.slice(0, index).split('\n').length;
        hits.push(`${relative(PROJECT_ROOT, file).replace(/\\/g, '/')}:${line}`);
      }
    }
  }
  return hits;
}

/**
 * 扫出"同一个 `className` 表达式里既有浅底类名又有 `text-zinc-400`"的位置。
 *
 * **判的是整块表达式，不是按行**（见 `classNameExpressions`）：`bg-white` 写一行、
 * `text-zinc-400` 写下一行，或者两者分别在模板字符串 / 条件分支的两支里——按行扫会漏掉，
 * 而这恰恰是真实写法。代价是**可能误报**：`${on ? 'bg-white' : 'bg-zinc-900'}` 与
 * `${on ? 'text-zinc-900' : 'text-zinc-400'}` 这种"两支各自自洽"的写法也会被抓。
 * 这是有意选择——多一次人工确认，好过漏掉一处 2.56:1 的正文（本仓的取向是 loud 优于 silent）。
 */
function lightBgZinc400Offenders(): string[] {
  const hits: string[] = [];
  for (const dir of SCAN_DIRS) {
    for (const file of collectSourceFiles(join(PROJECT_ROOT, dir))) {
      const source = stripComments(readFileSync(file, 'utf8'));
      for (const { expr, index } of classNameExpressions(source)) {
        if (!isLightBgWithZinc400(expr)) continue;
        const line = source.slice(0, index).split('\n').length;
        const oneLine = expr.replace(/\s+/g, ' ').trim();
        hits.push(`${relative(PROJECT_ROOT, file).replace(/\\/g, '/')}:${line}  ${oneLine}`);
      }
    }
  }
  return hits;
}

/**
 * 后台不得出现 `outline-none`。
 *
 * 后台的焦点环由 `app/globals.css` 里**一条作用域规则**统一提供：
 * `.admin-dark :is(a, button, input, select, textarea, [tabindex]):focus-visible { outline: … }`。
 *
 * **为什么任何一个 `outline-none` 都会破坏它**：`outline-none` 是工具类，在 `@layer utilities`；
 * 层序是 theme → base → components → utilities，**后面的层赢、与选择器优先级无关**。
 * 所以哪怕作用域规则的选择器权重更高，一个 `outline-none` 也会把它盖掉，
 * 让那个控件重新变回"键盘 Tab 过去看不到焦点"（WCAG 2.4.7）。
 *
 * **为什么是作用域规则而不是逐控件补类名**：改之前后台有 **29 处**控件写了 `outline-none`
 * 却不给替代。逐个补类名要改 29 处，而且下一个新写的控件照样会忘；作用域规则让
 * "默认就是对的"——与导航栏那次的取向一致（默认安全，例外显式登记）。
 *
 * `outline-hidden` 一并拦：它同样把 `outline-style` 设成 `none`。
 */
const ADMIN_DIRS = [join('app', 'admin'), join('components', 'admin')];
const KILLS_OUTLINE = /(?:focus(-visible)?:)?outline-(?:none|hidden)/g;

/** 作用域焦点环规则的两段判据（分开断言，免得被格式调整搞红）。 */
const ADMIN_FOCUS_SELECTOR = '.admin-dark :is(';
const ADMIN_FOCUS_OUTLINE = 'outline: 2px solid var(--admin-blue)';

/** 扫出后台里"会把作用域焦点环盖掉"的 outline 删除类。 */
function adminOutlineKills(): string[] {
  const hits: string[] = [];
  for (const dir of ADMIN_DIRS) {
    for (const file of collectSourceFiles(join(PROJECT_ROOT, dir))) {
      const source = stripComments(readFileSync(file, 'utf8'));
      for (const m of source.matchAll(KILLS_OUTLINE)) {
        const line = source.slice(0, m.index).split('\n').length;
        hits.push(`${relative(PROJECT_ROOT, file).replace(/\\/g, '/')}:${line}  ${m[0]}`);
      }
    }
  }
  return hits;
}

/**
 * 后台不得用 `onMouseEnter` / `onMouseLeave` **直接改 `style`**。
 *
 * 改之前后台有 **32 处**这种写法（14 个文件），全是 `e.currentTarget.style.background = …`
 * 这类命令式赋值。它的问题不是啰嗦：
 * ① 内联样式优先级最高，会**挡住任何 CSS 状态**（`hover:` 类、`:focus-visible` 都改不动它）；
 * ② 只在鼠标设备上有反馈，触屏与键盘拿不到同等提示；
 * ③ 每个元素都要自己写一对 enter/leave 并把基色抄对——抄错就会"移开鼠标后颜色不对"。
 *
 * 判据是"表达式里出现 `.style.`"。这样 `onMouseEnter={() => setHovering(true)}`
 * （`Sidebar` 的"悬停展开"是**布局逻辑**、不是样式）天然不匹配，**不需要白名单**。
 */
const MOUSE_HANDLER = /onMouse(?:Enter|Leave)=\{/g;

/** 抽出 `{` 起、按花括号配平的表达式原文。 */
function braceExpr(source: string, openIdx: number): string {
  let depth = 0;
  let i = openIdx;
  for (; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) break;
    }
  }
  return source.slice(openIdx + 1, i);
}

/** 扫出后台里"用鼠标事件直接改 style"的位置。 */
function mouseStyleMutations(): string[] {
  const hits: string[] = [];
  for (const dir of ADMIN_DIRS) {
    for (const file of collectSourceFiles(join(PROJECT_ROOT, dir))) {
      const source = stripComments(readFileSync(file, 'utf8'));
      for (const m of source.matchAll(MOUSE_HANDLER)) {
        const expr = braceExpr(source, m.index + m[0].length - 1);
        if (!/\.style\./.test(expr)) continue;
        const line = source.slice(0, m.index).split('\n').length;
        hits.push(`${relative(PROJECT_ROOT, file).replace(/\\/g, '/')}:${line}  ${m[0]}…style…`);
      }
    }
  }
  return hits;
}

describe('设计口径守卫', () => {
  it('不使用冷灰 gray-*（全站灰阶统一 zinc）', () => {
    const offenders = scan(COLD_GRAY);
    expect(
      offenders,
      `冷灰 gray-* 偏蓝，与全站 zinc 中性灰混用会让同一块界面出现两种底色。` +
        `改用同档 zinc（gray-900→zinc-900、gray-300→zinc-300…）：\n${offenders.join('\n')}`,
    ).toEqual([]);
  });

  it('圆角只用 full / 2xl 两档', () => {
    const offenders = scan(OFF_TIER_RADIUS);
    expect(
      offenders,
      `圆角档位只有 rounded-full（胶囊/圆形/徽章）与 rounded-2xl（容器与控件）。` +
        `小元素（≤32px）取 rounded-full —— 对它们两者渲染结果相同，取 full 只是把意图写明白：\n` +
        offenders.join('\n'),
    ).toEqual([]);
  });

  it('不使用 min-h-screen（移动端会被地址栏遮底）', () => {
    const offenders = scan(SCREEN_UNIT);
    expect(
      offenders,
      `改用 min-h-dvh（动态视口高度，随地址栏收放变化）：\n${offenders.join('\n')}`,
    ).toEqual([]);
  });

  it('图标字重档位在模块内决定，调用点不得自传 weight', () => {
    const offenders = scan(WEIGHT_AT_CALLSITE);
    expect(
      offenders,
      `迁到 Phosphor 后笔画粗细由 weight 决定（无 strokeWidth）。档位在 components/icons ` +
        `里统一取值，调用点自传 weight 等于把 86 处各自为政的决定又散回去：\n` +
        offenders.join('\n'),
    ).toEqual([]);
  });

  it('删了 outline 就必须给焦点环（focus:outline-none 不能裸奔）', () => {
    const offenders = focusRingOffenders();
    expect(
      offenders,
      `写 focus:outline-none 等于声明"我接管焦点样式"，那就必须给出替代。\n` +
        `键盘用户 Tab 到这里会看不到焦点在哪（WCAG 2.4.7）。补 focus-visible:ring-2 即可\n` +
        `（鼠标点击不显示、键盘导航显示）：\n${offenders.join('\n')}`,
    ).toEqual([]);
  });

  it('后台不得写 outline-none（会盖掉作用域焦点环）', () => {
    const offenders = adminOutlineKills();
    expect(
      offenders,
      `后台的焦点环由 globals.css 的 .admin-dark :is(...):focus-visible 一条作用域规则统一提供。\n` +
        `outline-none / outline-hidden 在 @layer utilities，而层序是 theme→base→components→utilities，\n` +
        `后面的层赢、与选择器优先级无关——所以写一个就会把那条例外盖掉，控件重新变成"看不到焦点"。\n` +
        `直接删掉这些类即可，后台控件默认就有环：\n${offenders.join('\n')}`,
    ).toEqual([]);
  });

  it('后台作用域焦点环规则仍在 globals.css 里（防误删）', () => {
    // 上一条只保证"没人盖掉它"，这条保证"它本身还在"。少一条都是半个守卫。
    const css = readFileSync(join(PROJECT_ROOT, 'app', 'globals.css'), 'utf8');
    expect(css, `globals.css 里找不到后台焦点环规则的选择器「${ADMIN_FOCUS_SELECTOR}」`).toContain(
      ADMIN_FOCUS_SELECTOR,
    );
    expect(css, `globals.css 里找不到后台焦点环的描边「${ADMIN_FOCUS_OUTLINE}」`).toContain(
      ADMIN_FOCUS_OUTLINE,
    );
  });

  it('焦点指示色不得比 zinc-500 浅（zinc-400 落白底只有 2.56:1）', () => {
    const offenders = scan(TOO_LIGHT_FOCUS);
    expect(
      offenders,
      `焦点指示色要达 WCAG 非文本 3:1。实测（对白底）：zinc-50=1.04:1、zinc-200=1.21:1、` +
        `zinc-300=1.41:1、zinc-400=2.56:1，都不达标；zinc-500=4.83:1 起才合格。\n` +
        `公开页表单控件现在有统一默认（globals.css 里 main :is(input,select,textarea):focus-visible），` +
        `一般**不需要**再写 focus: 类；要覆盖就用 zinc-500 或更深的：\n${offenders.join('\n')}`,
    ).toEqual([]);
  });

  it('浅底不用 zinc-400：只允许出现在登记过的深色底文件里', () => {
    const actual = countByFile(scan(ZINC_400_TEXT));
    const registered: Record<string, number> = {};
    for (const [file, entry] of Object.entries(ZINC_400_ON_DARK_BG)) registered[file] = entry.count;

    expect(
      actual,
      `zinc-400 的分布与登记表不符。\n实际：${JSON.stringify(actual)}\n登记：${JSON.stringify(registered)}\n` +
        `新增的那处：落在浅底上 → 改 text-zinc-500（白底 4.7:1）；底色确实是深的 → 把文件登记进 ` +
        `ZINC_400_ON_DARK_BG 并在 why 里写明。少了的那处：把登记值同步调小——登记表不许留假数。`,
    ).toEqual(registered);
  });

  it('浅底不用 zinc-400：同一个 className 表达式里两者并存即违规（按表达式判，不按行）', () => {
    const offenders = lightBgZinc400Offenders();
    expect(
      offenders,
      `同一个 className 表达式里同时出现浅底类名（bg-white / bg-zinc-50）与 text-zinc-400 —— ` +
        `zinc-400 落白底 / zinc-50 上只有 2.56:1，低于 WCAG AA 文本 4.5:1。` +
        `浅底上请改用 text-zinc-500 或更深：\n${offenders.join('\n')}`,
    ).toEqual([]);
  });

  it('后台不得用 onMouseEnter/Leave 直接改 style（改用 hover: 类）', () => {
    const offenders = mouseStyleMutations();
    expect(
      offenders,
      `命令式改 style 有三个问题：内联样式优先级最高、会挡住任何 CSS 状态；触屏/键盘拿不到同等反馈；\n` +
        `每处都要自己抄对基色，抄错就"移开鼠标后颜色不对"。改用 Tailwind 的 hover: 类\n` +
        `（CSS 变量值写 hover:bg-[var(--admin-bg-hover)] 这种任意值）：\n${offenders.join('\n')}`,
    ).toEqual([]);
  });

  it('不引用已删除的 accent-dark / font-heading', () => {    const offenders = scan(DEAD_TOKENS);
    expect(
      offenders,
      `--accent-dark 已收敛为 --accent-hover（同色相加深档）；--font-heading 与 --font-sans ` +
        `取值完全相同、属摆设性 token，已删除。引用它们只会让下一个人以为改这里能换字体/换金色：\n` +
        offenders.join('\n'),
    ).toEqual([]);
  });

  it('青瓷填充上不用 zinc-900（对比度 3.89:1 不达标）', () => {
    const offenders = scan(ACCENT_FILL_DARK_TEXT);
    expect(
      offenders,
      `zinc-900 在 --accent (#4F7F72) 上只有 3.89:1。白字约 4.55:1，主操作请改用 bg-ink text-white：\n` +
        offenders.join('\n'),
    ).toEqual([]);
  });

  it('间距、字号、圆角与 globals.css 是同一组数', () => {
    const css = readFileSync(join(PROJECT_ROOT, 'app/globals.css'), 'utf8');
    const missing = [
      ...Object.entries(SPACING).map(([key, value]) => [`--space-${key}`, value] as const),
      ...Object.entries(TYPE_SCALE).map(([key, value]) => [`--type-${key}`, value] as const),
      ...Object.entries(RADIUS).map(([key, value]) => [`--kv-radius-${key}`, value] as const),
    ]
      .filter(([name, value]) => !css.includes(`${name}: ${value};`))
      .map(([name, value]) => `${name} 应为 ${value}`);
    expect(missing, missing.join('\n')).toEqual([]);
    expect(css).toContain('--space-shell: var(--space-6);');
    expect(css).toContain('--space-section: var(--space-24);');
    expect(css).toContain('border-radius: var(--kv-radius-lg)');
    expect(css).not.toMatch(/border-radius:\s*20px/);
    // Tailwind 的 rounded-* 占用 --radius-sm/md/lg，不能在 :root 上覆盖。
    expect(css).not.toMatch(/^\s*--radius-(?:sm|md|lg|pill):/m);
  });

  it('吸顶偏移走 --nav-height，不在页面里硬编码 top-20', () => {
    const css = readFileSync(join(PROJECT_ROOT, 'app', 'globals.css'), 'utf8');
    expect(css, '--nav-height 必须定义在 :root').toContain('--nav-height: var(--space-20);');
    expect(css, '--spacing-nav 必须映射 --nav-height，否则 top-nav 类名不生成').toContain(
      '--spacing-nav: var(--nav-height);',
    );
    // 自检：坏样例必须被识别，否则这条守卫恒绿。
    expect('sticky top-20 z-20'.match(/\bsticky\s+top-20\b/)).toHaveLength(1);

    const offenders = scan(/\bsticky\s+top-20\b/g);
    expect(
      offenders,
      `吸顶偏移必须写 top-nav（= --nav-height = --space-20）。\n` +
        `硬编码 top-20 抄在四个列表页，导航一改高就四处漂移；此前 top-16 压住筛选条已踩过一次。\n` +
        offenders.join('\n'),
    ).toEqual([]);
    // 防空转：页面若全部删掉吸顶（而不是换用变量），上面那条也会"通过"。
    const usages = scan(/\bsticky\s+top-nav\b/g).length;
    expect(usages, `top-nav 使用点只有 ${usages} 处，守卫可能扫错目录或吸顶被整批删掉`).toBeGreaterThanOrEqual(4);
  });

  it('壳与关键列表走间距 / 字号阶梯，首页不再用 py-32', () => {
    const read = (rel: string) => readFileSync(join(PROJECT_ROOT, rel), 'utf8');
    const home = read('app/HomeClient.tsx');
    const latest = read('components/home/LatestNews.tsx');
    expect(home).not.toMatch(/\bpy-32\b/);
    expect(latest).not.toMatch(/\bpy-32\b/);
    expect(home).toContain('py-section');
    expect(home).toContain('text-h1');
    expect(latest).toContain('text-h2');
    expect(read('app/admin/layout.tsx')).toContain('p-shell');
    expect(read('app/products/ProductsClient.tsx')).toContain('text-h1');
    expect(read('app/products/ProductsClient.tsx')).toContain('py-section-list');
    expect(read('app/cases/CasesClient.tsx')).toContain('text-h2');
    expect(read('app/news/NewsClient.tsx')).toContain('py-hero');
    const adminTitles = scan(/\btext-2xl\b/g, { dirs: ['app/admin'] });
    expect(
      adminTitles,
      `后台页题用 text-h3（22px），不要退回 text-2xl：\n${adminTitles.join('\n')}`,
    ).toEqual([]);
  });

  it('globals.css 的青砚 token 与 lib/design.ts 是同一组 hex', () => {
    const css = readFileSync(join(PROJECT_ROOT, 'app/globals.css'), 'utf8');
    const declared: Record<string, string> = {
      '--ink': CELADON_INK.ink,
      '--ink-soft': CELADON_INK.inkSoft,
      '--slate': CELADON_INK.slate,
      '--muted': CELADON_INK.muted,
      '--border': CELADON_INK.border,
      '--surface': CELADON_INK.surface,
      '--surface-raised': CELADON_INK.surfaceRaised,
      '--surface-hover': CELADON_INK.surfaceHover,
      '--accent': CELADON_INK.accent,
      '--accent-hover': CELADON_INK.accentHover,
      '--accent-deep': CELADON_INK.accentDeep,
      '--danger': CELADON_INK.danger,
      '--success': CELADON_INK.success,
      '--warning': CELADON_INK.warning,
    };
    const missing = Object.entries(declared)
      .filter(([name, hex]) => !new RegExp(`${name}:\\s*${hex}`, 'i').test(css))
      .map(([name, hex]) => `${name} 应为 ${hex}`);
    expect(missing, missing.join('\n')).toEqual([]);
    expect(css).toMatch(/\.btn-primary\s*\{[^}]*background:\s*var\(--ink\)/);
    expect(css).not.toMatch(/--accent:\s*#C4A484/i);
    expect(css).not.toMatch(/--admin-blue:\s*#2563eb/i);
  });

  it('不残留黄铜、admin-blue 与浅粉错误字面量', () => {
    const offenders = scan(RETIRED_BRAND_HEX);
    expect(
      offenders,
      `这些 hex 已退出产品代码：黄铜、蓝色主色、浅粉错误、深色 option。` +
        `改用 globals.css 的 token 或 lib/admin-theme.ts：\n${offenders.join('\n')}`,
    ).toEqual([]);
  });

  it('语义色走 token，不写 amber / emerald / red 字面量', () => {
    // 自检：正则必须能匹配已知坏样例。少了这一条，正则若被写错就是"恒绿空转"的守卫。
    const badSample = 'bg-amber-50 text-emerald-600 border-red-100';
    expect(
      badSample.match(SEMANTIC_COLOR_LITERAL),
      '守卫正则失效：连已知的字面量都匹配不到，这条测试会变成恒绿',
    ).toHaveLength(3);
    // 好样例：token 引用不得被误报。
    const goodSample = 'bg-[var(--warning-soft)] text-[var(--success)] border-[var(--danger)]';
    expect(goodSample.match(SEMANTIC_COLOR_LITERAL)).toBeNull();

    const offenders = scan(SEMANTIC_COLOR_LITERAL);
    expect(
      offenders,
      `语义色必须用 globals.css 的 token：warning→--warning/--warning-soft、` +
        `success→--success/--success-soft、danger→--danger/--danger-soft。\n` +
        `字面量丢失前后台主题跟随能力，且 amber-50 (#FFFBEB) 与 --warning-soft (#FEF0C7) 肉眼不同。\n` +
        `边框用 color-mix(in_srgb,var(--warning)_30%,transparent)：\n${offenders.join('\n')}`,
    ).toEqual([]);
  });

  it('徽章配色是中性单色（案例行业 / 新闻分类共用同一常量）', () => {
    expect(BADGE_STYLE).toContain('bg-zinc-100');
    expect(BADGE_STYLE).toContain('text-zinc-700');
    // 曾经是 6 彩 + 4 彩 pastel，与「zinc 单色 + 黄铜刻线」的品牌语言冲突
    expect(BADGE_STYLE).not.toMatch(/blue|amber|emerald|violet|rose|cyan/);
  });

  it('CTA 带统一走 CtaBand 组件，不再写内联渐变', () => {
    // 自检：坏样例必须被正则识别，否则这条守卫恒绿。
    expect('bg-gradient-to-br from-ink via-ink-soft to-accent-deep'.match(INLINE_CTA_GRADIENT)).toHaveLength(1);
    expect(scan(INLINE_CTA_GRADIENT), `内联渐变残留（应全部改为 <CtaBand>）：\n${scan(INLINE_CTA_GRADIENT).join('\n')}`).toEqual([]);

    // 防空转：CtaBand 若被大量改回内联，行数会掉；只看"没有内联"会在全部删光时误判为通过。
    const usages = scan(CTA_BAND_USAGE).length;
    expect(
      usages,
      `CtaBand 使用点只有 ${usages} 处（下限 ${MIN_CTA_BAND_USAGES}）。` +
        `没有内联渐变但也没人用组件，说明守卫扫错了目录或组件被整批删掉。`,
    ).toBeGreaterThanOrEqual(MIN_CTA_BAND_USAGES);

    // 组件本身必须仍是 .cta-band（120deg）那套，防组件被改回内联同款渐变而"名存实亡"。
    const band = readFileSync(join(PROJECT_ROOT, 'components', 'layout', 'CtaBand.tsx'), 'utf8');
    expect(band, 'CtaBand 必须输出 .cta-band（globals.css 的 120deg 渐变）').toContain('className="cta-band');
  });

  it('不出现青紫渐变残留（#06d6f0 / #a855f7 字面量）', () => {
    const offenders = scan(GRADIENT_RESIDUE);
    expect(
      offenders,
      '这是早期脚手架期的第三套配色，与全站主色冲突且白字对比度不达标（青端 1.77:1 / 紫端 3.96:1，' +
        'AA 需 4.5:1；主 CTA 请用 Ink #12161A，白字约 18:1）：\n' +
        offenders.join('\n'),
    ).toEqual([]);
  });

  it('守卫自身有效：越界取值被识别，档位内的不被误报', () => {
    const tokens = (re: RegExp, s: string) => [...s.matchAll(re)].map(m => m[0]);

    // 冷灰：gray-* 全档都要报；zinc-* 一个都不能报
    expect(tokens(COLD_GRAY, 'bg-gray-900 text-gray-300 border-gray-200')).toEqual([
      'gray-900',
      'gray-300',
      'gray-200',
    ]);
    expect(tokens(COLD_GRAY, 'bg-zinc-900 text-zinc-300')).toEqual([]);

    // 圆角：档位内的两个不报；裸 rounded 与 lg/xl/sm 要报；SVG 属性 rounded="x" 不报
    expect(tokens(OFF_TIER_RADIUS, 'rounded-full rounded-2xl rounded-s-2 rounded-t')).toEqual([]);
    expect(tokens(OFF_TIER_RADIUS, 'rounded rounded-lg rounded-xl rounded-sm')).toEqual([
      'rounded',
      'rounded-lg',
      'rounded-xl',
      'rounded-sm',
    ]);
    // `rounded-2xl` 不能因为"含 rounded"被裸 rounded 那条误报
    expect(tokens(OFF_TIER_RADIUS, 'rounded-2xl')).toEqual([]);
    expect(tokens(OFF_TIER_RADIUS, '<rect rounded="4" />')).toEqual([]);

    // 字重：调用点自传 weight 要报；模块内部的对象字面量 weight: 不报
    expect(tokens(WEIGHT_AT_CALLSITE, 'weight="bold" weight={2}')).toEqual([
      'weight="',
      'weight={',
    ]);
    expect(tokens(WEIGHT_AT_CALLSITE, 'weight: WEIGHT')).toEqual([]);

    // 青紫残留：两个 hex 都要报（含大小写、含渐变写法）；后台调色板 token 一个都不能报
    expect(tokens(GRADIENT_RESIDUE, "linear-gradient(135deg, #06d6f0, #a855f7)")).toEqual([
      '#06d6f0',
      '#a855f7',
    ]);
    expect(tokens(GRADIENT_RESIDUE, 'color: #06D6F0')).toEqual(['#06D6F0']);
    expect(tokens(GRADIENT_RESIDUE, 'color: var(--admin-cyan) var(--admin-purple) #7c3aed')).toEqual([]);

    // 青瓷填充：深色字要报，白字（样卡 btn-accent）不报
    expect(tokens(ACCENT_FILL_DARK_TEXT, 'className="bg-accent text-white"')).toEqual([]);
    expect(tokens(ACCENT_FILL_DARK_TEXT, 'className="bg-accent text-zinc-900"').length).toBe(1);
    expect(tokens(ACCENT_FILL_DARK_TEXT, 'className="hover:bg-accent hover:text-zinc-900"').length).toBe(1);
    expect(tokens(RETIRED_BRAND_HEX, 'color: #C4A484; background: #2563eb')).toEqual([
      '#C4A484',
      '#2563eb',
    ]);
    expect(tokens(RETIRED_BRAND_HEX, 'color: var(--accent)')).toEqual([]);

    // 焦点环：删了 outline 有 ring 才放过；只 hover 出现环不算焦点指示
    const hasRing = (cls: string) => FOCUS_RING.test(cls);
    expect(hasRing('focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70')).toBe(true);
    expect(hasRing('focus:outline-none focus:ring-2')).toBe(true);
    expect(hasRing('focus:outline-none cursor-pointer')).toBe(false);
    // ring-offset 不是环本身
    expect(hasRing('focus:outline-none focus:ring-offset-2')).toBe(false);
    // hover 才出现的环不能当焦点指示
    expect(hasRing('focus:outline-none hover:ring-2')).toBe(false);
    // 没删 outline 的元素不受这条管（浏览器默认环还在）
    expect(OUTLINE_NONE.test('w-full rounded-2xl outline-none focus:ring-2')).toBe(false);

    // 后台：outline-none / outline-hidden 连同 focus 前缀都要被抓到
    const kills = (s: string) => [...s.matchAll(KILLS_OUTLINE)].map((m) => m[0]);
    expect(kills('w-full rounded-2xl text-sm outline-none border')).toEqual(['outline-none']);
    expect(kills('text-sm outline-hidden')).toEqual(['outline-hidden']);
    expect(kills('focus:outline-none focus:ring-2')).toEqual(['focus:outline-none']);
    expect(kills('focus-visible:outline-none')).toEqual(['focus-visible:outline-none']);
    // 不误伤：outline-offset / outline-blue-500 之类
    expect(kills('focus-visible:outline-offset-2 focus-visible:outline-blue-600')).toEqual([]);

    // 焦点指示色：比 zinc-500 浅的要报；zinc-500 及更深的不报
    const light = (s: string) => [...s.matchAll(TOO_LIGHT_FOCUS)].map((m) => m[0]);
    expect(light('focus:border-zinc-400 focus:ring-2 focus:ring-zinc-50')).toEqual([
      'focus:border-zinc-400',
      'focus:ring-zinc-50',
    ]);
    expect(light('focus-visible:ring-zinc-300')).toEqual(['focus-visible:ring-zinc-300']);
    expect(light('focus:border-zinc-500 focus:ring-2 focus:ring-zinc-900')).toEqual([]);
    expect(light('focus-visible:ring-white/70 focus:border-zinc-900')).toEqual([]);
    // 不带 focus 前缀的错误态着色不在这条规则管辖内
    expect(light('border-red-300 ring-2 ring-red-50')).toEqual([]);

    // 鼠标 handler 改 style：抓得到；状态驱动（不改 style）不抓
    const brace = (s: string) => {
      const m = /onMouse(?:Enter|Leave)=\{/.exec(s)!;
      return braceExpr(s, m.index + m[0].length - 1);
    };
    expect(/\.style\./.test(brace("onMouseEnter={e => { e.currentTarget.style.background = 'x'; }}"))).toBe(true);
    expect(
      /\.style\./.test(brace('onMouseEnter={() => setHovering(true)} onMouseLeave={() => setHovering(false)}')),
    ).toBe(false);
  });

  it('守卫自身有效：浅底 zinc-400 的两条规则都有判别力', () => {
    // 规则二判的是**整块 className 表达式**：两种语序都抓，`placeholder:` 变体也抓
    expect(isLightBgWithZinc400('bg-white text-sm text-zinc-400')).toBe(true);
    expect(isLightBgWithZinc400('text-zinc-400 bg-zinc-50')).toBe(true);
    expect(isLightBgWithZinc400('bg-white placeholder:text-zinc-400')).toBe(true);
    // 不误伤：深底、半透明白（bg-white/10 落深底上仍是深色）、更深一档、以及 bg-zinc-500
    expect(isLightBgWithZinc400('bg-zinc-900 text-zinc-400')).toBe(false);
    expect(isLightBgWithZinc400('bg-white/10 text-zinc-400')).toBe(false);
    expect(isLightBgWithZinc400('bg-white text-zinc-500')).toBe(false);
    expect(isLightBgWithZinc400('bg-zinc-500 text-zinc-400')).toBe(false);
    // 已知且有意接受的误报：两支各自自洽的三元式也会被抓 → 逼人看一眼，好过漏掉
    expect(
      isLightBgWithZinc400("${on ? 'bg-white' : 'bg-zinc-900'} ${on ? 'text-zinc-900' : 'text-zinc-400'}"),
    ).toBe(true);

    // ⚠️ 下面这条是**本次升级的理由**：两者不在一行时，按行扫会漏、按表达式扫必须抓到。
    // 用真换行构造（不写 '\n' 转义），读代码的人一眼能看出"确实跨了 4 行"。
    const NL = String.fromCharCode(10);
    const multiLineExpr = `cn(
      'bg-white',
      'text-zinc-400',
    )`;
    const exprs = classNameExpressions(`<p className={${multiLineExpr}}>x</p>`);
    expect(exprs).toHaveLength(1);
    // 上一行已钉住只有一条，取首元素安全
    expect(exprs[0]!.expr.split(NL)).toHaveLength(4);
    expect(isLightBgWithZinc400(exprs[0]!.expr)).toBe(true);
    // 行号指向 `className=` 那一行，而不是表达式结束行、也不是文件首行
    const src = `first
second
<p className={${multiLineExpr}}>x</p>`;
    const [only] = classNameExpressions(src);
    // 与上面的 exprs 同源：同一段 src 只会产出一条表达式（显式钉住，避免取空数组时静默 undefined）
    expect(classNameExpressions(src)).toHaveLength(1);
    expect(src.slice(0, only!.index).split(NL)).toHaveLength(3);

    // 登记表口径：按文件聚合，且"多了"与"少了"都要能反映出来（所以用相等而非不超过）
    expect(countByFile(['app/a.tsx:1  x', 'app/a.tsx:2  x', 'components/b.tsx:9  x'])).toEqual({
      'app/a.tsx': 2,
      'components/b.tsx': 1,
    });
    expect(countByFile([])).toEqual({});
  });

  it('守卫自身有效：扫描器确实读到了源码（防空转通过）', () => {
    // 上面几条规则"全绿"有两种可能：源码真的干净，或者扫描器根本没读到文件
    // （SCAN_DIRS 写错、路径解析错、遍历断掉…）。后者会让守卫永远绿着而不自知。
    // 这里用一个**必然存在**的类名反证扫描器在工作。
    const sanity = scan(/bg-zinc-900/g);
    expect(sanity.length).toBeGreaterThan(0);
    expect(sanity.some(hit => hit.includes(':'))).toBe(true);
  });

  it('守卫自身有效：注释里提到的类名不算违规', () => {
    // 文档里会解释"为什么把 gray-900 换成 zinc-900"，那不是违规
    expect(stripComments('/* 页脚此前用 bg-gray-900，已改 zinc-900 */')).not.toContain('gray-900');
    expect(stripComments('{/* 别用 rounded-lg */}')).not.toContain('rounded-lg');
  });

  it('公开页全屏弹层 z-[60]，高于 Cookie 条 z-50（防弹层底部被盖）', () => {
    // Cookie 条在 ClientLayout 里位于 {children} 之后且 z-index:50，
    // 弹层若也是 z-50，同层级后来者居上 → 弹层底部的按钮被 Cookie 条盖住。
    // 后台是 standalone 页、无 Cookie 条，保持 z-50 即可，不在此守卫范围。
    const publicModals = [
      'app/download/DownloadClient.tsx',
      'app/products/[id]/ProductDetailClient.tsx',
      'components/EmailCaptureModal.tsx',
    ];
    for (const rel of publicModals) {
      const src = readFileSync(join(PROJECT_ROOT, rel), 'utf8');
      expect(
        src,
        `${rel} 的全屏弹层必须是 z-[60]（高于 Cookie 条 z-50），否则首次访问时弹层底部按钮被盖住`,
      ).toMatch(/fixed inset-0[^"']*z-\[60\]/);
      expect(src, `${rel} 不应退回 z-50`).not.toMatch(/fixed inset-0[^"']*z-50/);
    }
    // 自检：CSS 里 Cookie 条仍是 z-50，守卫的"低于谁"参照才有意义。
    const css = readFileSync(join(PROJECT_ROOT, 'app', 'globals.css'), 'utf8');
    expect(css).toMatch(/\.cookie-consent\s*\{[^}]*z-index:\s*50/);
  });
});
