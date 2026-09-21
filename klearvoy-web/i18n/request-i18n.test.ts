import { describe, expect, it } from 'vitest';
import { createRequestI18n, ensureClientI18n, type LocaleResources } from './index';
import en from './locales/en';
import ru from './locales/ru';

/**
 * SSR 并发隔离的**行为单测**（node 环境，不需要 jsdom）。
 *
 * 守的是什么：i18n 实例上的 `language` 是**可变**状态。修复前 SSR 复用一个进程级单例，
 * 请求 B 的 `changeLanguage` 会改写请求 A 正在用的语言 → A 渲染成别人的语言（实测 dev 约 3%）。
 * `createRequestI18n` 必须做到"一请求一实例、互不影响"。
 *
 * 判据取自**语言包里的标记串**（`productDetail.customizationAvailable`），
 * 与并发探针同口径（data-independent，不依赖数据库里恰好有哪种语言的译文）。
 */

const resources: LocaleResources = {
  en: { translation: en as unknown as Record<string, unknown> },
  ru: { translation: ru as unknown as Record<string, unknown> },
};

const MARKER = 'productDetail.customizationAvailable';
const EN_MARKER = 'Customization Available';
const RU_MARKER = 'Доступна кастомизация';

describe('createRequestI18n：请求级实例（SSR 并发隔离）', () => {
  it('每个请求一个独立实例，创建 B 不会改写 A 的语言（修复前单例做不到）', () => {
    const a = createRequestI18n(resources, 'en');
    const b = createRequestI18n(resources, 'ru');

    expect(a).not.toBe(b);
    expect(a.language).toBe('en');
    expect(b.language).toBe('ru');
    // 关键断言：建 ru 实例**之后**，en 实例的语言**仍是 en**。
    // 这正是单例做不到的事（见下方"反证"用例）。
    expect(a.language).toBe('en');
  });

  it('init 内联 resources 是同步的：返回后立刻能 t()（SSR 首帧即正确语言，无闪烁）', () => {
    const a = createRequestI18n(resources, 'en');
    const b = createRequestI18n(resources, 'ru');
    expect(a.t(MARKER)).toBe(EN_MARKER);
    expect(b.t(MARKER)).toBe(RU_MARKER);
  });

  it('请求语言缺该 key 时回退到 en（fallbackLng）', () => {
    const onlyEn: LocaleResources = { en: { translation: { probe: { onlyEn: 'EN-ONLY' } } } };
    const inst = createRequestI18n(onlyEn, 'ru');
    expect(inst.language).toBe('ru');
    expect(inst.t('probe.onlyEn')).toBe('EN-ONLY');
  });

  it('同语言多次创建也各自独立（不共享可变状态）', () => {
    const first = createRequestI18n(resources, 'en');
    const second = createRequestI18n(resources, 'en');
    createRequestI18n(resources, 'ru'); // 中间插入一个别的语言，不应影响上面两个
    expect(first).not.toBe(second);
    expect(first.language).toBe('en');
    expect(second.language).toBe('en');
  });
});

/**
 * **反证（root-cause proof）**：`ensureClientI18n` 返回的是模块级单例，第二次调用会**改写**
 * 它的 `language` —— 这就是"SSR 并发串语言"的机制本体。它存在的意义是**说明为什么 SSR
 * 路径绝不能碰单例**（源码守卫见 lib/i18nSsrIsolation.test.ts）。
 *
 * ⚠️ 浏览器端用它是对的（一个标签页一个用户、一次一种语言）；本用例描述的是
 * **把它用在 SSR 路径**会发生的坏结果，不是"它坏了"。
 */
describe('（反证）ensureClientI18n 是进程/标签页级单例', () => {
  it('两次调用返回同一实例，且第二次会改写它的 language', () => {
    const a = ensureClientI18n(resources, 'en');
    const b = ensureClientI18n(resources, 'ru');

    expect(a).toBe(b); // 同一个单例对象
    expect(a.language).toBe('ru'); // A 的语言被 B 改写 —— 并发下即"串语言"
    // 单例本身在"单用户"语义下是能用的（能翻译），问题只在 SSR 的并发共享。
    expect(a.t(MARKER)).toBe(RU_MARKER);
  });
});
