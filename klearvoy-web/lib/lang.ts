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

/** cookie 值 → 受支持语言；未知/缺失一律回落 en。 */
export function resolveLang(value: string | undefined | null): SupportedLang {
  if (value && (SUPPORTED_LANGS as readonly string[]).includes(value)) {
    return value as SupportedLang;
  }
  return DEFAULT_LANG;
}
