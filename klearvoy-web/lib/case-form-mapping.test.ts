import { describe, expect, it } from 'vitest';
import { SUPPORTED_LANGS } from './lang';
import { pickTranslated, type Translations } from './translations';
import { CASE_PRIMARY_FIELD, toForm, toPayload, validate, type CaseForm } from './case-form-mapping';

/**
 * 案例「表单模型 ↔ 请求体」映射（字段：title / description）。
 * 四条静默错误见 `product-form-mapping.test.ts` 的说明。
 */

const entity: { translations: Translations } = {
  translations: {
    zh: { title: '某酒店项目', description: '中文描述', reviewStatus: 'reviewed' },
    en: { title: 'Hotel Project', description: 'EN desc', reviewStatus: 'reviewed' },
  },
};

describe('case-form-mapping', () => {
  it('toForm：数据口径，逐语言取 title/description', () => {
    const form = toForm(entity);
    expect(Object.keys(form).sort()).toEqual(['en', 'zh']);
    // 上一行已钉住语言集合，zh 必然存在
    expect(form.zh!.title).toBe('某酒店项目');
    expect(form.zh!.description).toBe('中文描述');
  });

  it('toForm(null)：新建时模型为空（无任何译文行 → 不触碰任何语言）', () => {
    expect(toForm(null)).toEqual({});
  });

  it('① 只填了 zh → payload 只有 zh 一个键', () => {
    const { translations } = toPayload({ zh: { title: '某酒店项目', description: '' } });
    expect(Object.keys(translations)).toEqual(['zh']);
    expect(translations.zh).toEqual({ title: '某酒店项目', description: '' });
  });

  it('② 清空某语言主字段 → 该语言键仍在、title 为空串（= 删该语言行）', () => {
    const form = toForm(entity);
    form.ru = { title: '', description: '' };
    const { translations } = toPayload(form);
    expect('ru' in translations).toBe(true);
    expect(translations.ru![CASE_PRIMARY_FIELD]).toBe('');
  });

  it('③ 未触碰的语言不进 payload', () => {
    const { translations } = toPayload(toForm(entity));
    expect(Object.keys(translations).sort()).toEqual(['en', 'zh']);
    for (const lang of ['ru', 'es', 'pt', 'ar', 'he', 'pl', 'sr', 'uk']) {
      expect(translations[lang]).toBeUndefined();
    }
  });

  it('④ 反例：改用 pickTranslated 填表单会凭空多出 8 种语言', () => {
    const wrong: CaseForm = {};
    for (const lang of SUPPORTED_LANGS) {
      wrong[lang] = {
        title: pickTranslated(entity.translations, lang, 'title'),
        description: pickTranslated(entity.translations, lang, 'description'),
      };
    }
    expect(Object.keys(toPayload(wrong).translations)).toHaveLength(10);
    expect(Object.keys(toPayload(toForm(entity)).translations)).toHaveLength(2);
  });

  it('validate：zh 标题必填；en 出现则不可清空', () => {
    expect(validate({ zh: { title: '', description: '' } })['zh.title']).toBeTruthy();
    expect(validate({ zh: { title: '标题' } })).toEqual({});
    expect(validate({ zh: { title: '标题' }, en: { title: '' } })['en.title']).toContain('不可清空');
  });
});
