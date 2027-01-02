import { describe, expect, it } from 'vitest';
import { articleJsonLd, organizationJsonLd, productJsonLd, safeJsonLd } from './seo';
import { cleanDictDisplayName, cleanDictList, resolveImageUrl } from './media';

describe('safeJsonLd and structured data helpers', () => {
  it('escapes HTML breakout characters and JS line separators', () => {
    const out = safeJsonLd({
      name: '</script><script>alert("x")</script> & \u2028\u2029',
    });
    expect(out).not.toContain('</script>');
    expect(out).not.toContain('<');
    expect(out).not.toContain('>');
    expect(out).not.toContain('&');
    expect(out).toContain('\\u003c/script\\u003e');
    expect(out).toContain('\\u0026');
    expect(out).toContain('\\u2028');
    expect(out).toContain('\\u2029');
    expect(JSON.parse(out).name).toContain('</script>');
  });

  it('uses icon-512.png as organization logo', () => {
    const org = organizationJsonLd('https://v2.klearvoy.com/');
    expect(org.url).toBe('https://v2.klearvoy.com');
    expect(org.logo).toBe('https://v2.klearvoy.com/assets/images/icons/icon-512.png');
  });

  it('includes category, material, and offers in productJsonLd', () => {
    const prod = productJsonLd({
      name: 'Handle A',
      description: 'Precision handle',
      sku: 'KV-100',
      category: 'Handles',
      material: 'Aluminum',
      image: 'https://v2.klearvoy.com/oss-media/p.jpg',
      url: 'https://v2.klearvoy.com/en/products/p1/',
    });
    expect(prod.category).toBe('Handles');
    expect(prod.material).toBe('Aluminum');
    expect(prod.offers.availability).toBe('https://schema.org/InStock');
    expect(prod.offers.url).toBe('https://v2.klearvoy.com/en/products/p1/');
  });

  it('includes publisher and mainEntityOfPage in articleJsonLd', () => {
    const art = articleJsonLd({
      headline: 'New Factory Line',
      description: 'Summary',
      url: 'https://v2.klearvoy.com/en/news/n1/',
      siteUrl: 'https://v2.klearvoy.com',
      datePublished: '2026-05-01',
    });
    expect(art.mainEntityOfPage).toBe('https://v2.klearvoy.com/en/news/n1/');
    expect(art.publisher.logo.url).toBe('https://v2.klearvoy.com/assets/images/icons/icon-512.png');
  });
});

describe('media OSS proxy rewrite and dictionary cleaning', () => {
  it('rewrites both http and https legacy OSS URLs to same-origin /oss-media/', () => {
    expect(resolveImageUrl('https://klearvoy.oss-cn-guangzhou.aliyuncs.com/products/a.jpg')).toBe(
      '/oss-media/products/a.jpg',
    );
    expect(resolveImageUrl('http://klearvoy.oss-cn-guangzhou.aliyuncs.com/cases/b.png')).toBe(
      '/oss-media/cases/b.png',
    );
    expect(resolveImageUrl('https://cdn.other.example/img.webp')).toBe(
      'https://cdn.other.example/img.webp',
    );
  });

  it('condenses 3+ slash-delimited synonym dumps while keeping short labels and grade specs intact', () => {
    expect(cleanDictDisplayName('灰色/哑灰/喷粉灰/太空灰')).toBe('灰色');
    expect(cleanDictDisplayName('304/316/430')).toBe('304/316/430');
    expect(cleanDictDisplayName('M4/M5/M6')).toBe('M4/M5/M6');
    expect(cleanDictDisplayName('Black / Matte')).toBe('Black / Matte');
    expect(cleanDictDisplayName('  Brushed Gold  ')).toBe('Brushed Gold');
    expect(cleanDictDisplayName('')).toBe('');
    expect(
      cleanDictList([
        { name: '灰色/哑灰/喷粉灰' },
        { name: '' },
        { name: 'Matte Black' },
      ]),
    ).toBe('灰色, Matte Black');
  });
});
