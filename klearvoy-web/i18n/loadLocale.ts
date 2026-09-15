/**
 * 语言包按需加载器（服务端首屏 + 客户端运行时切换共用）。
 *
 * 关键点：全部用**动态 import**，因此每个语言包是独立 chunk，不会进入首屏 JS bundle。
 * - 首屏：根布局（服务端）按 cookie 读到的语言，只加载「当前语言 + en 回退」，经 Providers
 *   的 props 直接交给客户端 i18n 初始化 —— 首屏渲染即正确语言、无英文闪烁，且首屏 JS 不再包含
 *   其余 9 个未使用的语言包（约 -90% locale 体积）。
 * - 切换：LanguageSwitcher 在用户主动切到某个尚未加载的语言时才动态 import 该包（罕见操作，
 *   异步加载可接受），不占用首屏预算。
 *
 * 语言代码必须与 lib/lang.ts 的 SUPPORTED_LANGS 完全一致（避免漂移）。
 */

export interface LocaleModule {
  default: Record<string, unknown>;
}

const loaders: Record<string, () => Promise<LocaleModule>> = {
  en: () => import('./locales/en'),
  zh: () => import('./locales/zh'),
  ru: () => import('./locales/ru'),
  es: () => import('./locales/es'),
  pt: () => import('./locales/pt'),
  ar: () => import('./locales/ar'),
  he: () => import('./locales/he'),
  pl: () => import('./locales/pl'),
  sr: () => import('./locales/sr'),
  uk: () => import('./locales/uk'),
};

export function loadLocale(code: string): Promise<LocaleModule> {
  const loader = loaders[code];
  if (!loader) return loaders.en();
  return loader();
}
