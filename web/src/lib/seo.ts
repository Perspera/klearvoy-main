import { DEFAULT_LANG, LANG_HTML_MAP, ORDERED_LANGS, localeHref, stripLangPrefix, type Lang } from '../i18n';

export const SITE_URL =
  (typeof import.meta !== 'undefined' && import.meta.env?.PUBLIC_SITE_URL) ||
  'https://www.klearvoy.com';

export interface HreflangLink {
  hreflang: string;
  href: string;
}

export function buildCanonical(lang: Lang, subPath: string, siteUrl = SITE_URL): string {
  const base = siteUrl.replace(/\/$/, '');
  return `${base}${localeHref(lang, subPath)}`;
}

export function buildAlternates(pathname: string, siteUrl = SITE_URL): HreflangLink[] {
  const base = siteUrl.replace(/\/$/, '');
  const subPath = stripLangPrefix(pathname);
  const links: HreflangLink[] = ORDERED_LANGS.map((lang) => ({
    hreflang: LANG_HTML_MAP[lang],
    href: `${base}${localeHref(lang, subPath)}`,
  }));
  links.push({
    hreflang: 'x-default',
    href: `${base}${localeHref(DEFAULT_LANG, subPath)}`,
  });
  return links;
}

export function organizationJsonLd(siteUrl = SITE_URL) {
  const base = siteUrl.replace(/\/$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Klearvoy Hardware',
    url: base,
    logo: `${base}/assets/images/brand/logo.svg`,
    contactPoint: {
      '@type': 'ContactPoint',
      telephone: '+86-198-7859-9413',
      contactType: 'sales',
      email: 'info@klearvoy.com',
      availableLanguage: ORDERED_LANGS,
    },
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'Block B, No.168, Yihe Industrial Zone, Lishui Town, Nanhai District',
      addressLocality: 'Foshan',
      addressRegion: 'Guangdong',
      addressCountry: 'CN',
    },
  };
}

export function productJsonLd(params: {
  name: string;
  description: string;
  sku: string;
  image?: string;
  url: string;
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: params.name,
    description: params.description,
    sku: params.sku,
    brand: { '@type': 'Brand', name: 'Klearvoy' },
    image: params.image ? [params.image] : undefined,
    url: params.url,
  };
}

export function articleJsonLd(params: {
  headline: string;
  description: string;
  image?: string;
  datePublished?: string;
  url: string;
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: params.headline,
    description: params.description,
    image: params.image ? [params.image] : undefined,
    datePublished: params.datePublished || undefined,
    author: { '@type': 'Organization', name: 'Klearvoy' },
    url: params.url,
  };
}
