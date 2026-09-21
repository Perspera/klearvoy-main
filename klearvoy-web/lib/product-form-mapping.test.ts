import { describe, expect, it } from 'vitest';
import { SUPPORTED_LANGS } from './lang';
import { pickTranslated, type Translations } from './translations';
import {
  PRODUCT_PRIMARY_FIELD,
  toForm,
  toPayload,
  validate,
  type ProductForm,
} from './product-form-mapping';

/**
 * 产品「表单模型 ↔ 请求体」映射。
 *
 * 这里锁的是四条**静默**错误（都不报错，只在数据里留下痕迹）：
 * ① 只填了 zh 却发了一堆空语言；② 清空某语言被当成"没动"；③ 没碰过的语言被发出去；
 * ④ 用展示口径（`pickTranslated`）填表单 → 回退链把 10 种语言全填满、凭空造译文。
 */

/** 只有 zh/en 两种语言的实体（真实数据的典型形态）。 */
const entity: { translations: Translations } = {
  translations: {
    zh: { name: '阻尼铰链', description: '中文描述', reviewStatus: 'reviewed' },
    en: { name: 'Soft-close Hinge', description: 'EN desc', reviewStatus: 'reviewed' },
  },
};

describe('product-form-mapping', () => {
  it('toForm 走数据口径（translationEntry）：只有真实存在译文行的语言进模型', () => {
    const form = toForm(entity);
    expect(Object.keys(form).sort()).toEqual(['en', 'zh']);
    expect(form.zh.name).toBe('阻尼铰链');
    expect(form.zh.description).toBe('中文描述');
  });

  it('toForm(null)：新建时模型为空（无任何译文行 → 不触碰任何语言）', () => {
    // 数据口径下"没有行就不进模型"：新建实体 10 种语言都为空，谁都不出现，
    // 用户之后编辑哪个语言，哪个语言才进模型（见 withField）。
    expect(toForm(null)).toEqual({});
    expect(toForm(undefined)).toEqual({});
  });

  it('① 只填了 zh → payload 只有 zh 一个键', () => {
    const form: ProductForm = { zh: { name: '阻尼铰链', description: '' } };
    const { translations } = toPayload(form);
    expect(Object.keys(translations)).toEqual(['zh']);
    expect(translations.zh).toEqual({ name: '阻尼铰链', description: '' });
  });

  it('② 清空某语言主字段 → 该语言键仍在、主字段为空串（= 删该语言行），不是整个省略', () => {
    const form = toForm(entity);
    form.ru = { name: '', description: '' }; // 用户把俄语名清空了
    const { translations } = toPayload(form);
    expect('ru' in translations).toBe(true);
    expect(translations.ru[PRODUCT_PRIMARY_FIELD]).toBe('');
  });

  it('③ 未触碰的语言不进 payload', () => {
    const { translations } = toPayload(toForm(entity));
    expect(Object.keys(translations).sort()).toEqual(['en', 'zh']);
    for (const lang of ['ru', 'es', 'pt', 'ar', 'he', 'pl', 'sr', 'uk']) {
      expect(translations[lang]).toBeUndefined();
    }
  });

  it('④ 反例：改用 pickTranslated（展示口径）填表单，会凭空多出 8 种语言的条目', () => {
    // 回退链会把 en/zh 的值当成"每种语言自己的值"，于是 10 种语言全部被填满。
    const wrong: ProductForm = {};
    for (const lang of SUPPORTED_LANGS) {
      wrong[lang] = {
        name: pickTranslated(entity.translations, lang, 'name'),
        description: pickTranslated(entity.translations, lang, 'description'),
      };
    }
    expect(Object.keys(toPayload(wrong).translations)).toHaveLength(10);
    // 正确口径只有真实存在的 2 种——这就是 toForm 必须走 translationEntry 的原因。
    expect(Object.keys(toPayload(toForm(entity)).translations)).toHaveLength(2);
  });

  it('validate：产品创建要求 zh 与 en 名称都非空', () => {
    expect(validate({ zh: { name: '', description: '' } })).toMatchObject({
      'zh.name': expect.any(String),
    });
    expect(validate({ zh: { name: '名', description: '' } })).toMatchObject({
      'en.name': expect.any(String),
    });
    expect(
      validate({ zh: { name: '名', description: '' }, en: { name: 'Name', description: '' } }),
    ).toEqual({});
  });
});
