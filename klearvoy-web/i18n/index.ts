'use client';

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

/**
 * i18n 实例的**两个来源**（按运行环境分流，见下）——这是本文件存在的全部理由。
 *
 * ## 背景（B11 多语言迁移 + SSR 并发串语言事故）
 *
 * 语言包不再在模块加载时静态全部 import（那样会把 10 个语言包 ~300KB 全打进首屏 JS）。
 * 改为：首屏只携带「当前语言 + en 回退」（由根布局在服务端加载后经 Providers 的 props 传入），
 * 运行时切换到的其它语言由 LanguageSwitcher 用 loadLocale 按需动态加载。
 * 详见 i18n/loadLocale.ts 与 app/layout.tsx。
 *
 * ## ⚠️ 事故复盘：模块单例的「语言」是进程级可变状态，SSR 并发下会串
 *
 * 模块级导出的 `i18n` 单例上有一个**可变的** `language` 字段。`changeLanguage()` 改的正是
 * 它。浏览器端每标签页只有一个用户，单例天然正确；但 **SSR 是一个 Node 进程并发服务多个请求**：
 * 请求 A(en) 在 `await` 处让出后，请求 B(ru) 调用 `changeLanguage('ru')` 会改写 A 正在用的
 * `i18n.language`，于是 A 后续渲染（客户端组件在 SSR 期间读 `i18n.language`）读到 B 的语言。
 *
 * 下面旧注释自称"避免不同请求的语言包互相污染"——它只覆盖了 **resources（语言包）**，
 * **漏掉了「当前语言」这一项**，而事故恰恰出在这一项上。
 *
 * ## 修复口径（架构师方案 A）
 *
 * - **SSR**：每请求用 `createRequestI18n()` 建一个**独立实例**（纯工厂，不碰单例、不设
 *   `bootstrapped`），经 `I18nextProvider` 下发 → 无跨请求共享的可变语言状态。
 * - **浏览器**：仍用模块单例（`ensureClientI18n()`），一个标签页一个用户，且 LanguageSwitcher
 *   改语言改的正是它；`lib/api.ts` 等模块级使用者也继续用它。
 */
export interface LocaleResources {
  [code: string]: { translation: Record<string, unknown> };
}

let bootstrapped = false;

/**
 * **请求级 i18n 实例工厂（SSR 专用）**。
 *
 * - 每次调用 `createInstance()` 建一个全新实例，互不共享可变状态 → 并发请求不会串语言。
 * - `resources` 内联时 `init()` 是**同步**的（i18next 26：`loadResources` 走同步回调），
 *   返回后 `instance.language` 立即正确 → SSR 首帧即正确语言、无需 `await`。
 * - **刻意不调用 `initReactI18next`**：那会改写 react-i18next 的模块级默认实例，
 *   反而把"请求级"破坏成"全局"（见设计 §7.3 共享知识）。
 * - **刻意不触碰模块单例、不设 `bootstrapped`**：本函数必须是纯工厂（守卫见
 *   lib/i18nSsrIsolation.test.ts）。
 */
export function createRequestI18n(resources: LocaleResources, lng: string): typeof i18n {
  const instance = i18n.createInstance();
  instance.init({
    resources,
    lng,
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
  });
  return instance;
}

/**
 * 用「服务端传入的资源」初始化（或增量补齐）**浏览器端** i18n 单例。
 *
 * ⚠️ **仅客户端可调用**：它会改写模块单例的 `language`（`:changeLanguage`），
 * 在 SSR 路径调用即重新引入本次修掉的并发串语言。SSR 一律走 `createRequestI18n()`。
 *
 * - 首次调用：同步 init（resources 内联，无异步加载 → 首屏直接是正确语言，无闪烁）。
 * - 后续调用（客户端重渲染 / LanguageSwitcher 补齐语言包）：仅补齐缺失的语言包并校正当前语言，
 *   避免重复 init 报错。
 * - 返回同一个单例，api.ts 等模块级使用者拿到的就是它。
 */
export function ensureClientI18n(resources: LocaleResources, lng: string): typeof i18n {
  if (!bootstrapped) {
    i18n.use(initReactI18next).init({
      resources,
      lng,
      fallbackLng: 'en',
      interpolation: { escapeValue: false },
    });
    bootstrapped = true;
  } else {
    for (const [code, bundle] of Object.entries(resources)) {
      if (!i18n.hasResourceBundle(code, 'translation')) {
        i18n.addResourceBundle(code, 'translation', bundle.translation, true, true);
      }
    }
    if (i18n.language !== lng) {
      i18n.changeLanguage(lng);
    }
  }
  return i18n;
}

/** 模块单例。**仅浏览器端使用**（`lib/api.ts` 的错误码翻译、LanguageSwitcher 切语言）。 */
export default i18n;
