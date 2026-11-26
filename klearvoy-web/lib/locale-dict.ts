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
  nav: { home: string; products: string; cases: string; news: string };
  a11y: { breadcrumb: string };
  productDetail: { home: string; customizationDescription: string };
  about: { title: string; heroSubtitle: string; storyDescription2: string };
  products: { title: string; metaDescription: string };
  cases: {
    title: string;
    heroSubtitle: string;
    /** 详情页（OP-09）：返回列表 + 咨询入口 + 行业标签查表。 */
    backToList: string;
    inquireSimilarProject: string;
    inquireMessage: string;
    browseProducts: string;
    contactUs: string;
    relatedTitle: string;
    continueTitle: string;
    /** 详情找不到这条案例时的空态，不走 404。 */
    missingTitle: string;
    missingHint: string;
    /** 行业标签是动态键（`cases.sectors.<code>`），只能按查表暴露，不能逐个声明。 */
    sectors: Record<string, string>;
  };
  news: {
    title: string;
    heroSubtitle: string;
    /** 详情页（OP-09）：返回列表 + 咨询入口 + 分类标签查表。 */
    backToList: string;
    inquire: string;
    inquireMessage: string;
    contactUs: string;
    relatedTitle: string;
    continueTitle: string;
    /** 详情找不到这篇文章时的空态，不走 404。 */
    missingTitle: string;
    missingHint: string;
    categories: Record<string, string>;
  };
  contact: { title: string; metaDescription: string; subjects: { inquiry: string } };
  download: { title: string; subtitle: string };
  privacy: { title: string; intro: string };
  auth: { loginTitle: string; registerTitle: string };
  /** 系列落地页（OP-24）：服务端要出 metadata 与可见文案，因此四个 key 都在这里声明。 */
  seriesPage: {
    metaDescription: string;
    productCount: string;
    empty: string;
    emptyHint: string;
    backToAll: string;
  };
  /** 系列页收尾 CTA 复用首页那一套（与 /products 页底部同一个区块）。 */
  home: { documentTitle: string; contactCTA: { title: string; subtitle: string; button: string } };
  /** 404。根布局的默认标题是英文，这里按 cookie 语言换文档标题。 */
  notFound: { title: string; description: string; backHome: string; browseProducts: string };
  /** 首页「最新动态」区块（OP-25）：服务端渲染，文案也从这里取。 */
  latestNews: { title: string; subtitle: string; viewAll: string };
}

export const LOCALE_DICT: Record<string, ServerLabels> = { en, zh, ru, es, pt, ar, he, pl, sr, uk };

export function dictFor(lang: string): ServerLabels {
  return LOCALE_DICT[lang] ?? en;
}
