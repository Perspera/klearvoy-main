import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PROJECT_ROOT, stripComments } from './sourceScan';

/**
 * i18n **SSR 隔离**的源码守卫（B11 并发串语言修复，架构师方案 A）。
 *
 * 守的是什么：SSR 渲染文案时必须用**请求级** i18n 实例，绝不能触碰**模块级单例**。
 * 单例上的 `language` 是进程级可变状态，一个 Node 进程并发服务多请求时会被互相改写
 * （实测 dev 约 3% 的响应渲染成别的访客的语言，且状态码 200、无报错 → 只能靠守卫发现）。
 *
 * 为什么是"源码守卫"而不是"行为测试"：行为测试只能覆盖"本次写下的那两行"；
 * 而这条约束的本质是**"SSR 路径不许出现某种调用"**——将来有人顺手在 `Providers` 里
 * 加一句 `ensureClientI18n(...)` 或 `changeLanguage(...)`，只有源码守卫能拦住。
 *
 * 口径对齐 `lib/rtl.test.ts`：正则抽成常量，并**自证正则有效**（防空转）——
 * 一段必然含违规的假源码必须被判红，一段不含的必须不误报。
 */

const read = (rel: string) => stripComments(readFileSync(join(PROJECT_ROOT, rel), 'utf8'));

const providers = read('components/Providers.tsx');
const i18nIndex = read('i18n/index.ts');

/** SSR 分支：`typeof window === 'undefined' ? createRequestI18n(...)`。 */
const SSR_BRANCH = /typeof window === 'undefined'\s*\?\s*createRequestI18n\(/;
/** 客户端分支：`... : ensureClientI18n(...)`。 */
const CLIENT_BRANCH = /:\s*ensureClientI18n\(/;
/** 任何"改写全局语言"的调用（`changeLanguage(`）。 */
const CHANGE_LANGUAGE = /changeLanguage\s*\(/;
/** 纯工厂 `export function createRequestI18n(...) { ... }`。 */
const FACTORY = /export function createRequestI18n\([\s\S]*?\n}/;

describe('i18n SSR 隔离守卫', () => {
  it('SSR 渲染不得改写模块级 i18n 单例的语言', () => {
    expect(
      SSR_BRANCH.test(providers),
      'components/Providers.tsx 缺少环境分流：SSR 分支必须是 ' +
        "`typeof window === 'undefined' ? createRequestI18n(...)`（请求级实例）。",
    ).toBe(true);

    expect(
      CLIENT_BRANCH.test(providers),
      'components/Providers.tsx 的浏览器分支应走 `ensureClientI18n(...)`（标签页级单例）。',
    ).toBe(true);

    expect(
      CHANGE_LANGUAGE.test(providers),
      'components/Providers.tsx 出现 `changeLanguage(` —— 它改的是进程级单例的语言，' +
        'SSR 并发下会串语言（本修复要消灭的正是这个）。SSR 请走 createRequestI18n。',
    ).toBe(false);
  });

  it('i18n/index.ts 必须提供纯工厂 createRequestI18n（用 createInstance，不碰 bootstrapped）', () => {
    const body = i18nIndex.match(FACTORY)?.[0] ?? '';
    expect(body, 'i18n/index.ts 缺少 `export function createRequestI18n(...) { ... }`。').not.toBe('');
    expect(body, 'createRequestI18n 必须用 `createInstance(` 建独立实例（纯工厂）。').toContain(
      'createInstance(',
    );
    expect(
      body.includes('bootstrapped'),
      'createRequestI18n 体内出现 `bootstrapped` —— 纯工厂不得触碰模块单例（否则又把请求级变回全局）。',
    ).toBe(false);
  });

  it('守卫自身有效（防空转）', () => {
    // ① 含 changeLanguage 的假源码必须被判违规；不含的必须不误报。
    expect(CHANGE_LANGUAGE.test("i18n.changeLanguage('ru')")).toBe(true);
    expect(CHANGE_LANGUAGE.test('const a = 1;')).toBe(false);
    // 且真实文件确实不含 —— 证明上面"false"不是因为正则恒假。
    expect(CHANGE_LANGUAGE.test(providers)).toBe(false);

    // ② 工厂正则能命中真工厂，且不命中"别的函数"。
    expect(
      FACTORY.test('export function createRequestI18n(res, lng) {\n  return createInstance();\n}'),
    ).toBe(true);
    expect(FACTORY.test('export function ensureClientI18n(res, lng) {\n  return i18n;\n}')).toBe(false);

    // ③ SSR 分支正则：命中真代码，不命中"注释里提了一嘴"。
    expect(SSR_BRANCH.test(providers)).toBe(true);
    expect(SSR_BRANCH.test("// typeof window === 'undefined' 说明")).toBe(false);
  });
});
