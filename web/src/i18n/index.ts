import en from './locales/en';
import zh from './locales/zh';
import ru from './locales/ru';
import es from './locales/es';
import pt from './locales/pt';
import ar from './locales/ar';
import he from './locales/he';
import pl from './locales/pl';
import sr from './locales/sr';
import uk from './locales/uk';
import type { LocaleMessages } from './locales/types';

export const ORDERED_LANGS = ['en', 'zh', 'ru', 'es', 'pt', 'ar', 'he', 'pl', 'sr', 'uk'] as const;
export type Lang = (typeof ORDERED_LANGS)[number];

export const DEFAULT_LANG: Lang = 'en';
export const RTL_LANGS: readonly Lang[] = ['ar', 'he'];

export const LANG_LABELS: Record<Lang, string> = {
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

export const LANG_HTML_MAP: Record<Lang, string> = {
  en: 'en',
  zh: 'zh-CN',
  ru: 'ru',
  es: 'es',
  pt: 'pt',
  ar: 'ar',
  he: 'he',
  pl: 'pl',
  sr: 'sr',
  uk: 'uk',
};

const DICTIONARIES: Record<Lang, LocaleMessages> = {
  en,
  zh,
  ru,
  es,
  pt,
  ar,
  he,
  pl,
  sr,
  uk,
};

export function isSupportedLang(value: string | undefined | null): value is Lang {
  return !!value && (ORDERED_LANGS as readonly string[]).includes(value);
}

export function resolveLang(value: string | undefined | null): Lang {
  return isSupportedLang(value) ? value : DEFAULT_LANG;
}

export function isRtl(lang: string | undefined | null): boolean {
  return !!lang && (RTL_LANGS as readonly string[]).includes(lang);
}

export function getMessages(lang: string | undefined | null): LocaleMessages {
  return DICTIONARIES[resolveLang(lang)];
}

export function t(
  lang: string | undefined | null,
  path: string,
  vars?: Record<string, string | number>,
): string {
  const dict = getMessages(lang) as unknown as Record<string, unknown>;
  const fallback = DICTIONARIES[DEFAULT_LANG] as unknown as Record<string, unknown>;
  const lookup = (obj: Record<string, unknown>): string | undefined => {
    let cur: unknown = obj;
    for (const part of path.split('.')) {
      if (cur && typeof cur === 'object' && part in (cur as Record<string, unknown>)) {
        cur = (cur as Record<string, unknown>)[part];
      } else {
        return undefined;
      }
    }
    return typeof cur === 'string' ? cur : undefined;
  };

  let str = lookup(dict) ?? lookup(fallback) ?? path;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll(`{{${k}}}`, String(v));
    }
  }
  return str;
}

/**
 * Formats product/model counts using CLDR plural rules per locale so Slavic
 * (ru/pl/sr/uk) and Arabic (ar) display grammatically correct noun forms.
 */
export function formatModelCount(lang: Lang, count: number): string {
  if (lang === 'zh') return `共 ${count} 款`;
  if (lang === 'en') return `${count} ${count === 1 ? 'model' : 'models'}`;
  let cat: Intl.LDMLPluralRule = 'other';
  try {
    cat = new Intl.PluralRules(LANG_HTML_MAP[lang] || lang).select(count);
  } catch {
    cat = count === 1 ? 'one' : 'other';
  }
  switch (lang) {
    case 'ru':
      if (cat === 'one') return `${count} модель`;
      if (cat === 'few') return `${count} модели`;
      return `${count} моделей`;
    case 'uk':
      if (cat === 'one') return `${count} модель`;
      if (cat === 'few') return `${count} моделі`;
      return `${count} моделей`;
    case 'pl':
      if (cat === 'one') return `${count} model`;
      if (cat === 'few') return `${count} modele`;
      return `${count} modeli`;
    case 'sr':
      if (cat === 'one') return `${count} model`;
      if (cat === 'few') return `${count} modela`;
      return `${count} modela`;
    case 'ar':
      if (cat === 'one') return 'موديل واحد';
      if (cat === 'two') return 'موديلان';
      if (cat === 'few') return `${count} موديلات`;
      return `${count} موديل`;
    case 'he':
      return count === 1 ? 'דגם אחד' : `${count} דגמים`;
    case 'es':
    case 'pt':
      return `${count} ${count === 1 ? 'modelo' : 'modelos'}`;
    default:
      return t(lang, 'home.seriesCount', { total: count });
  }
}

/** Build a locale-prefixed internal path (always trailing slash for static HTML routes). */
export function localeHref(lang: Lang, subPath = '/'): string {
  const clean = subPath.startsWith('/') ? subPath : `/${subPath}`;
  if (clean === '/') return `/${lang}/`;
  const [pathAndQuery, hash] = clean.split('#');
  const [p, query] = (pathAndQuery || '/').split('?');
  const normalizedPath = p && p !== '/' ? (p.endsWith('/') ? p : `${p}/`) : '/';
  const qs = query ? `?${query}` : '';
  const hs = hash ? `#${hash}` : '';
  return `/${lang}${normalizedPath}${qs}${hs}`;
}

/** Strip leading /[lang] prefix from pathname to get the canonical sub-path. */
export function stripLangPrefix(pathname: string): string {
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length > 0 && isSupportedLang(parts[0])) {
    const rest = parts.slice(1).join('/');
    return rest ? `/${rest}/` : '/';
  }
  return pathname.startsWith('/') ? pathname : `/${pathname}`;
}

export function getLangStaticPaths() {
  return ORDERED_LANGS.map((lang) => ({ params: { lang } }));
}
