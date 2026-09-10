/**
 * 服务端按语言取文案。
 *
 * 用途：需要在**服务端**产出与页面可见文案一致的文本时（当前是各页的 title/description/canonical
 * 与产品详情页、关于我们页的面包屑 JSON-LD）。
 * 浏览器端组件继续走 react-i18next（i18n/index.ts），不要从这里取。
 *
 * 只声明服务端真正用到的 key：这样既能在编译期发现某个语言缺 key（缺 key 会导致页面直接
 * 显示字面量 key，是真实事故），又不会把语言包之间的其他结构差异变成编译期约束。
 */
import en from '../i18n/locales/en';
import zh from '../i18n/locales/zh';
import ru from '../i18n/locales/ru';
import es from '../i18n/locales/es';
import pt from '../i18n/locales/pt';
import ar from '../i18n/locales/ar';
import he from '../i18n/locales/he';
import pl from '../i18n/locales/pl';
import sr from '../i18n/locales/sr';
import uk from '../i18n/locales/uk';

export interface ServerLabels {
  nav: { home: string; products: string };
  productDetail: { home: string; customizationDescription: string };
  about: { title: string; heroSubtitle: string; storyDescription2: string };
  products: { title: string; metaDescription: string };
  cases: { title: string; heroSubtitle: string };
  news: { title: string; heroSubtitle: string };
  contact: { title: string; metaDescription: string };
  download: { title: string; subtitle: string };
  auth: { loginTitle: string; registerTitle: string };
}

export const LOCALE_DICT: Record<string, ServerLabels> = { en, zh, ru, es, pt, ar, he, pl, sr, uk };

export function dictFor(lang: string): ServerLabels {
  return LOCALE_DICT[lang] ?? en;
}
