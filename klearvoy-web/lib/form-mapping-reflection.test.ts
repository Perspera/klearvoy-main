import { describe, expect, it } from 'vitest';
import { PRODUCT_FIELDS, toPayload as productPayload } from './product-form-mapping';
import { NEWS_FIELDS, toPayload as newsPayload } from './news-form-mapping';
import { CASE_FIELDS, toPayload as casePayload } from './case-form-mapping';
import { SERIES_FIELDS, toPayload as seriesPayload } from './series-form-mapping';
import { STYLE_FIELDS, toPayload as stylePayload } from './style-form-mapping';
import type { TranslationFieldSpec } from './translation-form';

/**
 * 五个 `*-form-mapping` 的**字段双写反射用例**。
 *
 * ## 这条用例在堵什么
 *
 * 每个映射文件都把字段清单写了两遍：`X_FIELDS` 声明一次，`toPayload` 再逐字段手抄一次
 * （`translations[lang] = { title: fields.title ?? '', summary: … }`）。加一个可翻译字段时
 * 只改 `X_FIELDS` 而漏改 `toPayload`，症状是**前端能填、后端收不到** ——
 * `tsc` 不报错（两边都是可选字段）、`vitest` 也不红，运营只会发现"填了没生效"。
 *
 * 所以这里不测具体文案，只测**结构**：拿一份"每个字段都填了空串"的表单跑 `toPayload`，
 * 断言下发出去的键集合与 `X_FIELDS` 的 key 集合**完全相等**。
 * - 少了 → 该字段被静默丢掉（本条要抓的缺陷）；
 * - 多了 → `toPayload` 里写了个清单里没有的键（拼错字段名的另一种形态）。
 *
 * ⚠️ 为什么不用「键集合 ⊆ 清单」这种单向断言：漏字段的方向恰好是"清单有、payload 没有"，
 * 只做子集判断会漏掉一半（与守卫设计里那条"单向规则堵不住反向漂移"同源）。
 */

/** 把字段清单摊成"每个字段都是空串"的表单行。 */
function blankRow(fields: readonly TranslationFieldSpec[]): Record<string, string> {
  return Object.fromEntries(fields.map((field) => [field.key, '']));
}

function keysOf(fields: readonly TranslationFieldSpec[]): string[] {
  return fields.map((field) => field.key).sort();
}

/**
 * 取下发出去的那一行的键。`translations` 是 `Record<string, X>`，索引访问带 `undefined`，
 * 这里显式判一次：`toPayload` 连该语言行都没产出时，反射用例的前提已经不成立，
 * 应该**响亮地失败**，而不是拿空数组去比对一个非空清单（那会红在别的原因上、把根因藏起来）。
 */
function keysOfRow(row: Record<string, unknown> | undefined): string[] {
  if (!row) throw new Error('toPayload 没有产出 zh 语言行');
  return Object.keys(row).sort();
}

describe('表单映射：字段清单与 toPayload 必须一一对应', () => {
  it('product', () => {
    const payload = productPayload({ zh: blankRow(PRODUCT_FIELDS) });
    expect(keysOfRow(payload.translations.zh)).toEqual(keysOf(PRODUCT_FIELDS));
  });

  it('news', () => {
    const payload = newsPayload({ zh: blankRow(NEWS_FIELDS) });
    expect(keysOfRow(payload.translations.zh)).toEqual(keysOf(NEWS_FIELDS));
  });

  it('case', () => {
    const payload = casePayload({ zh: blankRow(CASE_FIELDS) });
    expect(keysOfRow(payload.translations.zh)).toEqual(keysOf(CASE_FIELDS));
  });

  it('series', () => {
    const payload = seriesPayload({ slug: 'demo', translations: { zh: blankRow(SERIES_FIELDS) } });
    expect(keysOfRow(payload.translations.zh)).toEqual(keysOf(SERIES_FIELDS));
  });

  it('style', () => {
    const payload = stylePayload({ code: 'demo', translations: { zh: blankRow(STYLE_FIELDS) } });
    expect(keysOfRow(payload.translations.zh)).toEqual(keysOf(STYLE_FIELDS));
  });
});
