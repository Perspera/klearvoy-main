/**
 * 语言包的**形状基准**（OP-136）。
 *
 * 每个非 en 语言包都以 `satisfies LocaleMessages` 收尾 ⇒ 键**多一个少一个**、
 * 或值的**类型**不对（本该是字符串却是数组/对象），都会在 `tsc` 阶段直接报错，
 * 而不是等到运行时才发现某个语言少了文案（那种缺陷表现为"页面上突然出现英文/空白"，
 * 最难被测试抓到）。
 *
 * ## ⚠️ 为什么用 `typeof import('./en').default` 而不是 `import en from './en'`
 *
 * 后者是**值导入**。Next 的转译器是 SWC，在 `isolatedModules` 下它**看不到类型信息**，
 * 无法判断这个 import 只被 `typeof` 用到 ⇒ **会把 import 保留进产物**，
 * 于是每个语言包都多出一条对 en 的运行时依赖。
 * 而 `i18n/loadLocale.ts` 的注释明确写着"**每个语言包是独立 chunk**，不会进入首屏 JS bundle"
 * —— 那条约束会被这个多余的 import 悄悄破坏。
 *
 * `typeof import(...)` 是**纯类型位置**的导入表达式：它不产生任何运行时代码，
 * 任何转译器都会把它抹掉 ⇒ **零运行时开销**。语言包文件里也用 `import type`，
 * 同理必被抹除。
 */
export type LocaleMessages = typeof import('./en').default;
