/**
 * 语言代码的唯一事实来源（服务端与客户端共用）。
 *
 * 背景：root layout 此前只用 `cookie === 'zh' ? 'zh' : 'en'` 判断语言，而客户端的
 * i18n/index.ts 读的是完整 cookie——于是 ru/es/pt/ar/he/pl/sr/uk 这 8 种语言的访客
 * 每次刷新都会被 Providers 强制降级回英文。语言白名单必须与服务端、客户端、语言切换器
 * 三处一致，因此收敛到本模块。
 */

export const SUPPORTED_LANGS = ['en', 'zh', 'ru', 'es', 'pt', 'ar', 'he', 'pl', 'sr', 'uk'] as const;

export type SupportedLang = (typeof SUPPORTED_LANGS)[number];

export const DEFAULT_LANG: SupportedLang = 'en';

/**
 * 语言码 → **该语言自称**（native name）。
 *
 * 后台「10 语言编辑面板」要逐语言标注，用自称（Русский / العربية / 简体中文）比用英文名
 * 更便于运营核对"我正在填哪门语言"。这里与 `SUPPORTED_LANGS` 一一对应——两者必须同步，
 * 故紧挨着放；`TranslationsPanel.test.tsx` 会断言键集合等于 `SUPPORTED_LANGS`。
 */
export const LANG_LABELS: Record<SupportedLang, string> = {
  en: 'English',
  zh: '简体中文',
  ru: 'Русский',
  es: 'Español',
  pt: 'Português',
  ar: 'العربية',
  he: 'עברית',
  pl: 'Polski',
  sr: 'Srpski',
  uk: 'Українська',
};

/** RTL 语言（OP-29）：阿语/希伯来语翻译包早已就绪，但布局此前从不镜像。 */
export const RTL_LANGS: readonly string[] = ['ar', 'he'];

export function isRtl(lang: string | undefined | null): boolean {
  return !!lang && RTL_LANGS.includes(lang);
}

/** cookie 值 → 受支持语言；未知/缺失一律回落 en。 */
export function resolveLang(value: string | undefined | null): SupportedLang {
  if (value && (SUPPORTED_LANGS as readonly string[]).includes(value)) {
    return value as SupportedLang;
  }  return DEFAULT_LANG;
}

/**
 * 记住用户选择的语言（仅浏览器端）：localStorage 供客户端 i18n 读取，cookie 供 SSR 读取
 * （根布局按 cookie 决定 `<html lang>` 与文案语言）。
 *
 * 为什么抽成模块函数而不是写在组件里：在组件中直接 `document.cookie = …` 会被 React Compiler 的
 * `react-hooks/immutability` 判为 "This value cannot be modified"（对全局对象的赋值）。
 * 收敛到这里语义更清楚，将来加语言也只改一处。服务端调用是安全的 no-op。
 */
export function persistLanguage(code: SupportedLang): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem('language', code);
  // KV-46：HTTPS 下补 Secure，与登录 Cookie 同一安全口径；本地 http dev 不加，
  // 否则浏览器会直接丢弃该 Cookie，SSR 永远读不到语言选择。
  const secure = window.location.protocol === 'https:' ? ';Secure' : '';
  document.cookie = `language=${code};path=/;max-age=${60 * 60 * 24 * 365};SameSite=Lax${secure}`;
}
