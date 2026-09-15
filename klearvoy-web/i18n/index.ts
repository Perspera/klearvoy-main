'use client';

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

/**
 * 语言包不再在模块加载时静态全部 import（那样会把 10 个语言包 ~300KB 全打进首屏 JS）。
 * 改为：首屏只携带「当前语言 + en 回退」（由根布局在服务端加载后经 Providers 的 props 传入），
 * 运行时切换到的其它语言由 LanguageSwitcher 用 loadLocale 按需动态加载。
 * 详见 i18n/loadLocale.ts 与 app/layout.tsx。
 */
export interface LocaleResources {
  [code: string]: { translation: Record<string, unknown> };
}

let bootstrapped = false;

/**
 * 用「服务端传入的资源」初始化（或增量补齐）i18n 单例。
 * - 首次调用：同步 init（resources 内联，无异步加载 → 首屏直接是正确语言，无闪烁）。
 * - 后续调用（SSR 复用同一进程单例 / 客户端重渲染）：仅补齐缺失的语言包并校正当前语言，
 *   避免重复 init 报错，也避免不同请求的语言包互相污染。
 * 返回同一个单例，api.ts 等模块级使用者拿到的就是它。
 */
export function ensureI18n(resources: LocaleResources, lng: string): typeof i18n {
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

export default i18n;
