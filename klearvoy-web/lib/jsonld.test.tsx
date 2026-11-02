import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import JsonLd, { JsonLdScript } from '../components/JsonLd';
import { serializeJsonLd } from './jsonld';
import { collectSourceFiles, PROJECT_ROOT, scan } from './sourceScan';
import { join } from 'node:path';

/**
 * JSON-LD 写进 `<script type="application/ld+json">` 时，HTML 解析器不看 JSON 字符串边界：
 * 脚本数据态里第一次出现大小写不敏感的 `</script` 就会结束元素。
 *
 * `JSON.stringify` 只转义引号、反斜杠和控制字符，`<` 原样留下。
 * 本仓的输出走 `dangerouslySetInnerHTML`，React 对这条路径不做任何转义
 * （它对 `<script>` **字符串子节点**才做替换，而且只把单词 script 的 `s` 换成 `\u0073`，
 * `<` 仍在输出里——只替换字面量 `</script>` 也会漏掉 `</SCRIPT>`、`</script `）。
 * 所以转义必须发生在写入脚本之前，并且是「每一个 `<`」，不是某一种闭合写法。
 */

const BREAKOUTS = [
  '</script><script>alert(1)</script>',
  '</SCRIPT>',
  '</ScRiPt>',
  '</script ',
  '</script>',
  '<script>',
  '<!--',
  'a < b & c > d',
  'https://example.com/?a=1&b=2',
  'line\u2028sep\u2029',
];

function ldJsonBodies(html: string): string[] {
  const bodies: string[] = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  for (const match of html.matchAll(re)) {
    const attrs = match[1] ?? '';
    const body = match[2];
    if (body === undefined || !/type="application\/ld\+json"/.test(attrs)) continue;
    bodies.push(body);
  }
  return bodies;
}

function expectSafeScript(html: string, data: unknown) {
  const bodies = ldJsonBodies(html);
  // 正文里如果还有裸的 `</script>`，非贪婪匹配会切成多段，这里直接失败。
  expect(bodies, html).toHaveLength(1);
  const body = bodies[0] ?? '';
  expect(body, body).not.toContain('<');
  expect(JSON.parse(body)).toEqual(data);
  return body;
}

describe('serializeJsonLd', () => {
  it('JSON.stringify 本身留着能打断 script 的 <', () => {
    expect(JSON.stringify({ description: '</script>' })).toContain('</script>');
    expect(JSON.stringify({ description: '</SCRIPT>' })).toContain('<');
  });

  it('只改写 script 的 s 仍留下裸 <（这不是本仓要的转义）', () => {
    const partial = JSON.stringify({ description: '</script>' }).replace(
      /(<\/|<)(s)(cript)/gi,
      (_match, prefix: string, s: string, suffix: string) =>
        prefix + (s === 's' ? '\\u0073' : '\\u0053') + suffix,
    );
    expect(partial).toContain('<');
    expect(serializeJsonLd({ description: '</script>' })).not.toContain('<');
  });

  it.each(BREAKOUTS)('把危险序列转成仍可 JSON.parse 的脚本正文：%j', (text) => {
    const data = { description: text, name: text, '<script>': text };
    const body = serializeJsonLd(data);
    // `<` 必须消失；`&` `>` 与行分隔符跟同一套转义一起处理，否则只修一种闭合写法。
    expect(body).not.toMatch(/[<>&\u2028\u2029]/);
    expect(JSON.parse(body)).toEqual(data);
  });

  it('普通文案与 URL 斜杠保持原样', () => {
    const data = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: 'Klearvoy',
      description: 'Premium hardware',
    };
    const body = serializeJsonLd(data);
    expect(body).toContain('https://schema.org');
    expect(JSON.parse(body)).toEqual(data);
  });
});

describe('发出的 JSON-LD script 正文', () => {
  it('对照：dangerouslySetInnerHTML + JSON.stringify 会被 </script> 提前闭合', () => {
    const html = renderToStaticMarkup(
      createElement('script', {
        type: 'application/ld+json',
        dangerouslySetInnerHTML: {
          __html: JSON.stringify({ description: '</script><script>alert(1)</script>' }),
        },
      }),
    );
    expect(html.match(/<\/script>/gi)?.length).toBeGreaterThan(1);
  });

  it.each([
    ['product', { '@type': 'Product', name: '拉手', description: BREAKOUTS[0] }],
    ['news', { '@type': 'Article', headline: BREAKOUTS[2], description: BREAKOUTS[5] }],
    ['case', { '@type': 'Article', headline: BREAKOUTS[6], description: BREAKOUTS[7] }],
  ] as const)('%s 文本进 JsonLdScript 后脚本正文不含裸 <', (_kind, data) => {
    const html = renderToStaticMarkup(createElement(JsonLdScript, { data }));
    const body = expectSafeScript(html, data);
    expect(body).toContain('\\u003c');
  });

  it('JsonLd 组件的 Product / Article / FAQ / 面包屑同样走这套转义', () => {
    const nasty = '</script><script>alert(1)</script>';
    const cases = [
      createElement(JsonLd, { type: 'Product', name: nasty, description: nasty }),
      createElement(JsonLd, {
        type: 'Article',
        headline: nasty,
        description: nasty,
        datePublished: '2026-01-01',
      }),
      createElement(JsonLd, {
        type: 'FAQPage',
        questions: [{ question: nasty, answer: nasty }],
      }),
      createElement(JsonLd, {
        type: 'BreadcrumbList',
        items: [{ name: nasty, url: 'https://www.klearvoy.com/a?x=1&y=2' }],
      }),
    ];
    for (const node of cases) {
      const html = renderToStaticMarkup(node);
      const bodies = ldJsonBodies(html);
      expect(bodies).toHaveLength(1);
      const body = bodies[0] ?? '';
      expect(body).not.toContain('<');
      const parsed = JSON.parse(body) as { description?: string; headline?: string; name?: string };
      const texts = JSON.stringify(parsed);
      expect(texts).toContain(nasty);
      expect(texts).not.toContain('\\u003c');
    }
  });
});

describe('JSON-LD 只从一个地方发出', () => {
  it('application/ld+json 只出现在 components/JsonLd.tsx', () => {
    const files = collectSourceFiles(join(PROJECT_ROOT, 'app')).concat(
      collectSourceFiles(join(PROJECT_ROOT, 'components')),
    );
    expect(files.length).toBeGreaterThan(10);

    const hits = scan(/application\/ld\+json/g);
    // 下限：组件自己仍在发这块脚本。扫不到就说明守卫空转。
    expect(hits.length).toBeGreaterThan(0);
    const outside = hits.filter((hit) => !hit.startsWith('components/JsonLd.tsx:'));
    expect(outside, '新的 JSON-LD 必须经 JsonLdScript，不要再内联 script').toEqual([]);
  });

  it('`<` 的 \\u003c 转义只写在 lib/jsonld.ts', () => {
    const hits = scan(/\\u003c/g, { dirs: ['app', 'components', 'lib'] });
    expect(hits.length).toBeGreaterThan(0);
    const outside = hits.filter((hit) => !hit.startsWith('lib/jsonld.ts:'));
    expect(outside, '不要在页面里散落 replace').toEqual([]);
  });
});
