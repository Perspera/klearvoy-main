import { describe, expect, it } from 'vitest';
import { CASE_FIELDS, validate as validateCase } from './case-form-mapping';
import { NEWS_FIELDS, validate as validateNews } from './news-form-mapping';
import { PRODUCT_FIELDS } from './product-form-mapping';
import { SERIES_FIELDS, validate as validateSeries } from './series-form-mapping';
import { STYLE_FIELDS, validate as validateStyle } from './style-form-mapping';
import { TRANSLATION_TEXT_MAX, type TranslationFieldSpec } from './translation-form';

/**
 * 各实体译文上限与请求 DTO 的 @Size 对齐。
 * 面板只读字段规格上的 maxLength，这里把数字钉住，避免改一边忘一边。
 */
function limitsOf(fields: readonly TranslationFieldSpec[]): Record<string, number | undefined> {
  return Object.fromEntries(fields.map((field) => [field.key, field.maxLength]));
}

describe('译文栏位 maxLength', () => {
  it('产品 / 新闻 / 案例 / 系列 / 风格与后端 @Size 一致', () => {
    expect(limitsOf(PRODUCT_FIELDS)).toEqual({ name: 200, description: TRANSLATION_TEXT_MAX });
    expect(TRANSLATION_TEXT_MAX).toBe(16_383);
    expect(limitsOf(NEWS_FIELDS)).toEqual({ title: 200, summary: 500, content: TRANSLATION_TEXT_MAX });
    expect(limitsOf(CASE_FIELDS)).toEqual({ title: 200, description: 2000 });
    expect(limitsOf(SERIES_FIELDS)).toEqual({ name: 100, description: 500 });
    expect(limitsOf(STYLE_FIELDS)).toEqual({
      name: 100,
      description: 500,
      styleKeywords: 255,
      targetCustomers: 255,
      pricePositioning: 100,
      designFeatures: 500,
    });
  });

  it('新闻标题超长在提交前报错，不改原文', () => {
    const title = '题'.repeat(201);
    const form = { zh: { title, summary: '', content: '' } };
    expect(validateNews(form)).toMatchObject({ 'zh.title': '标题长度不能超过200' });
    expect(form.zh.title).toBe(title);
  });

  it('案例描述、系列名称、风格关键词各自卡在上限上', () => {
    expect(validateCase({
      zh: { title: '标题', description: '描'.repeat(2001) },
    })).toMatchObject({ 'zh.description': '描述长度不能超过2000' });
    expect(validateSeries({
      slug: 'one-bar',
      translations: { zh: { name: '名'.repeat(101), description: '' } },
    })).toMatchObject({ 'zh.name': '名称长度不能超过100' });
    expect(validateStyle({
      code: 'modern',
      translations: { zh: { name: '名', styleKeywords: '键'.repeat(256) } },
    })).toMatchObject({ 'zh.styleKeywords': '风格关键词长度不能超过255' });
  });
});
