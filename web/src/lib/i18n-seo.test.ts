import { describe, expect, it } from 'vitest';
import { DEFAULT_LANG, formatModelCount, isRtl, localeHref, ORDERED_LANGS, RTL_LANGS, stripLangPrefix, t } from '../i18n';
import { buildAlternates, buildCanonical } from './seo';
import { FALLBACK_PRODUCT_IMAGE, pickCoverImage, resolveImageUrl } from './media';
import { workspaceLabels } from '../i18n/workspace';
import { formatMm, formatProductDimensions } from './workspaceStore';

describe('i18n helpers', () => {
  it('supports exactly 10 ordered languages with ar/he RTL', () => {
    expect(ORDERED_LANGS).toEqual(['en', 'zh', 'ru', 'es', 'pt', 'ar', 'he', 'pl', 'sr', 'uk']);
    expect(DEFAULT_LANG).toBe('en');
    expect(RTL_LANGS).toEqual(['ar', 'he']);
    expect(isRtl('ar')).toBe(true);
    expect(isRtl('he')).toBe(true);
    expect(isRtl('en')).toBe(false);
    expect(isRtl('zh')).toBe(false);
  });

  it('returns localized strings and interpolates variables', () => {
    expect(t('en', 'nav.home')).toBe('Home');
    expect(t('zh', 'nav.home')).not.toBe('Home');
    expect(t('en', 'products.showing', { shown: 5, total: 20 })).toBe('Showing 5 of 20 items');
    expect(t('ar', 'nav.products').length).toBeGreaterThan(0);
  });

  it('formats model counts with CLDR plural rules across locales', () => {
    expect(formatModelCount('zh', 62)).toBe('共 62 款');
    expect(formatModelCount('en', 1)).toBe('1 model');
    expect(formatModelCount('en', 62)).toBe('62 models');
    expect(formatModelCount('ru', 1)).toBe('1 модель');
    expect(formatModelCount('ru', 4)).toBe('4 модели');
    expect(formatModelCount('ru', 62)).toBe('62 модели');
    expect(formatModelCount('ru', 5)).toBe('5 моделей');
    expect(formatModelCount('ar', 1)).toBe('موديل واحد');
    expect(formatModelCount('ar', 2)).toBe('موديلان');
    expect(formatModelCount('ar', 6)).toBe('6 موديلات');
    expect(formatModelCount('ar', 115)).toBe('115 موديل');
  });

  it('builds trailing-slash locale paths and strips prefixes', () => {
    expect(localeHref('en', '/')).toBe('/en/');
    expect(localeHref('ar', '/products')).toBe('/ar/products/');
    expect(localeHref('zh', '/products?category=HANDLE')).toBe('/zh/products/?category=HANDLE');
    expect(stripLangPrefix('/ar/products/')).toBe('/products/');
    expect(stripLangPrefix('/zh/')).toBe('/');
  });
});

describe('SEO helpers', () => {
  it('generates all 10 hreflang links plus x-default', () => {
    const alts = buildAlternates('/ar/products/', 'https://www.klearvoy.com');
    expect(alts).toHaveLength(11);
    const langs = alts.map((a) => a.hreflang);
    expect(langs).toContain('en');
    expect(langs).toContain('zh-CN');
    expect(langs).toContain('ar');
    expect(langs).toContain('he');
    expect(langs).toContain('x-default');
    const xDefault = alts.find((a) => a.hreflang === 'x-default');
    expect(xDefault?.href).toBe('https://www.klearvoy.com/en/products/');
  });

  it('builds canonical URL for locale route', () => {
    expect(buildCanonical('es', '/about', 'https://www.klearvoy.com')).toBe(
      'https://www.klearvoy.com/es/about/',
    );
  });
});

describe('media helpers', () => {
  it('resolves legacy absolute OSS URLs and PocketBase relative API URLs', () => {
    expect(resolveImageUrl('https://klearvoy.oss-cn-guangzhou.aliyuncs.com/a.jpg')).toBe(
      '/oss-media/a.jpg',
    );
    expect(resolveImageUrl('/api/files/products/1/img.jpg', 'https://www.klearvoy.com')).toBe(
      'https://www.klearvoy.com/api/files/products/1/img.jpg',
    );
    expect(resolveImageUrl('')).toBe(FALLBACK_PRODUCT_IMAGE);
    expect(
      pickCoverImage([
        { url: 'https://cdn.example.com/1.jpg', is_cover: false },
        { url: 'https://cdn.example.com/cover.jpg', is_cover: true },
      ]),
    ).toBe('https://cdn.example.com/cover.jpg');
  });
});

describe('workspace labels and unit conversion', () => {
  it('provides non-empty workspace labels for all 10 locales', () => {
    for (const lang of ORDERED_LANGS) {
      const labels = workspaceLabels(lang);
      expect(labels.searchBtn.length).toBeGreaterThan(0);
      expect(labels.specBag.length).toBeGreaterThan(0);
      expect(labels.compare.length).toBeGreaterThan(0);
      expect(labels.bagToContact.length).toBeGreaterThan(0);
    }
  });

  it('converts dimensions accurately between mm and inches', () => {
    expect(formatMm(25.4, 'in')).toBe('1.00 in');
    expect(formatMm(320, 'mm')).toBe('320 mm');
    expect(
      formatProductDimensions({ dimsMm: { l: 254, w: 25.4, h: null, t: null } }, 'in'),
    ).toBe('L 10.00 in × W 1.00 in');
    expect(
      formatProductDimensions({ dimsMm: { l: 120, w: 20, h: 30 }, size_text: '120×20' }, 'mm'),
    ).toBe('L 120 mm × W 20 mm × H 30 mm');
    expect(formatProductDimensions({ size_text: '160 mm C-C' }, 'mm')).toBe('160 mm C-C');
  });

  it('resolves all critical page i18n keys to real strings across all 10 locales', () => {
    const requiredKeys = [
      'contact.nameRequired',
      'contact.nameTooShort',
      'contact.emailRequired',
      'contact.emailInvalid',
      'contact.messageRequired',
      'contact.messageTooShort',
      'download.categories.video',
      'emailCapture.companyOptional',
      'emailCapture.emailInvalid',
      'emailCapture.saveFailed',
      'emailCapture.submitAndDownload',
      'emailCapture.skipAndDownload',
      'emailCapture.submitting',
      'cases.inquireSimilarProject',
      'news.heroSubtitle',
      'news.inquireMessage',
      'auth.emailInvalid',
      'auth.registerFailed',
      'auth.errors.INVALID_CREDENTIALS',
      'auth.errors.ACCOUNT_DISABLED',
      'auth.errors.EMAIL_ALREADY_EXISTS',
    ];
    for (const lang of ORDERED_LANGS) {
      for (const key of requiredKeys) {
        const val = t(lang, key);
        expect(val, `${lang}:${key}`).not.toBe(key);
        expect(val.trim().length, `${lang}:${key}`).toBeGreaterThan(0);
      }
      expect(workspaceLabels(lang).loading.length).toBeGreaterThan(0);
    }
  });
});
