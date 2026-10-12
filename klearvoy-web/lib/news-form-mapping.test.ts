import { describe, expect, it } from 'vitest';
import { SUPPORTED_LANGS } from './lang';
import { pickTranslated, type Translations } from './translations';
import { NEWS_PRIMARY_FIELD, toForm, toPayload, validate, type NewsForm } from './news-form-mapping';

/**
 * 新闻「表单模型 ↔ 请求体」映射（字段：title / summary / content）。
 * 四条静默错误见 `product-form-mapping.test.ts` 的说明。
 */

const entity: { translations: Translations } = {
  translations: {
    zh: { title: '公司新闻', summary: '中文摘要', content: '中文正文', reviewStatus: 'reviewed' },
    en: { title: 'Company News', summary: 'EN summary', content: 'EN body', reviewStatus: 'reviewed' },
  },
};

describe('news-form-mapping', () => {
  it('toForm：数据口径，逐语言取 title/summary/content', () => {
    const form = toForm(entity);
    expect(Object.keys(form).sort()).toEqual(['en', 'zh']);
    // 上一行已钉住语言集合，zh 必然存在
    expect(form.zh!.title).toBe('公司新闻');
    expect(form.zh!.summary).toBe('中文摘要');
    expect(form.zh!.content).toBe('中文正文');
  });

  it('toForm(null)：新建时模型为空（无任何译文行 → 不触碰任何语言）', () => {
    expect(toForm(null)).toEqual({});
  });

  it('① 只填了 zh → payload 只有 zh 一个键', () => {
    const { translations } = toPayload({ zh: { title: '公司新闻', summary: '', content: '' } });
    expect(Object.keys(translations)).toEqual(['zh']);
    expect(translations.zh).toEqual({ title: '公司新闻', summary: '', content: '' });
  });

  it('② 清空某语言主字段 → 该语言键仍在、title 为空串（= 删该语言行）', () => {
    const form = toForm(entity);
    form.ru = { title: '', summary: '', content: '' };
    const { translations } = toPayload(form);
    expect('ru' in translations).toBe(true);
    expect(translations.ru![NEWS_PRIMARY_FIELD]).toBe('');
  });

  it('③ 未触碰的语言不进 payload', () => {
    const { translations } = toPayload(toForm(entity));
    expect(Object.keys(translations).sort()).toEqual(['en', 'zh']);
    for (const lang of ['ru', 'es', 'pt', 'ar', 'he', 'pl', 'sr', 'uk']) {
      expect(translations[lang]).toBeUndefined();
    }
  });

  it('④ 反例：改用 pickTranslated 填表单会凭空多出 8 种语言', () => {
    const wrong: NewsForm = {};
    for (const lang of SUPPORTED_LANGS) {
      wrong[lang] = {
        title: pickTranslated(entity.translations, lang, 'title'),
        summary: pickTranslated(entity.translations, lang, 'summary'),
        content: pickTranslated(entity.translations, lang, 'content'),
      };
    }
    expect(Object.keys(toPayload(wrong).translations)).toHaveLength(10);
    expect(Object.keys(toPayload(toForm(entity)).translations)).toHaveLength(2);
  });

  it('validate：zh 标题必填；en 出现则不可清空', () => {
    expect(validate({ zh: { title: '', summary: '', content: '' } })['zh.title']).toBeTruthy();
    expect(validate({ zh: { title: '标题' } })).toEqual({});
    expect(validate({ zh: { title: '标题' }, en: { title: '' } })['en.title']).toContain('不可清空');
  });
});
