import { describe, expect, it } from 'vitest';
import { SUPPORTED_LANGS } from './lang';
import { pickTranslated, type Translations } from './translations';
import {
  STYLE_FIELDS,
  STYLE_PRIMARY_FIELD,
  normalizeCode,
  toForm,
  toPayload,
  validate,
  type StyleForm,
} from './style-form-mapping';

/**
 * 风格系列「表单模型 ↔ 请求体」映射（6 字段 + `code`）。
 *
 * 覆盖两条容易"编译过、运行错"的口径：
 * <ol>
 *   <li><b>数据口径读入</b>：只有"真的存在该语言行"的语言才进模型（否则提交时凭空造译文行）；</li>
 *   <li><b>`code` 只 trim、不校验字符集</b>：与后端 `normalizeCode` 一致——多写字符集校验
 *       会把后端本不拒的"含中文/下划线"的编码错误地拦下。</li>
 * </ol>
 */

const entity: { code: string; translations: Translations } = {
  code: 'modern-minimal',
  translations: {
    zh: {
      name: '现代简约',
      description: '中文描述',
      styleKeywords: '简约',
      targetCustomers: '年轻家庭',
      pricePositioning: '中端',
      designFeatures: '无拉手',
      reviewStatus: 'reviewed',
    },
    en: {
      name: 'Modern Minimal',
      description: 'EN desc',
      styleKeywords: 'minimal',
      targetCustomers: 'young families',
      pricePositioning: 'mid',
      designFeatures: 'handleless',
      reviewStatus: 'reviewed',
    },
  },
};

describe('style-form-mapping：6 字段字段集', () => {
  it('STYLE_FIELDS 恰为 6 个字段，主字段是 name', () => {
    expect(STYLE_FIELDS.map((f) => f.key)).toEqual([
      'name',
      'description',
      'styleKeywords',
      'targetCustomers',
      'pricePositioning',
      'designFeatures',
    ]);
    expect(STYLE_PRIMARY_FIELD).toBe('name');
  });
});

describe('toForm：数据口径读入', () => {
  it('带 code + 只读"真的存在该语言行"的语言', () => {
    const form = toForm(entity);
    expect(form.code).toBe('modern-minimal');
    expect(Object.keys(form.translations).sort()).toEqual(['en', 'zh']);
    // 上一行已钉住语言集合，zh 必然存在
    expect(form.translations.zh!.name).toBe('现代简约');
    expect(form.translations.zh!.styleKeywords).toBe('简约');
    expect(form.translations.zh!.targetCustomers).toBe('年轻家庭');
    expect(form.translations.zh!.pricePositioning).toBe('中端');
    expect(form.translations.zh!.designFeatures).toBe('无拉手');
  });

  it('toForm(null)：新建时 code 为空、译文模型为空（不触碰任何语言）', () => {
    expect(toForm(null)).toEqual({ code: '', translations: {} });
  });

  it('缺失的字段补空串（不出现 undefined，受控输入不会变非受控）', () => {
    const form = toForm({ code: 'c', translations: { zh: { name: '名', reviewStatus: 'reviewed' } } });
    // 上一行已钉住语言集合，zh 必然存在
    expect(form.translations.zh!.description).toBe('');
    expect(form.translations.zh!.styleKeywords).toBe('');
    expect(form.translations.zh!.designFeatures).toBe('');
  });
});

describe('toPayload：6 字段折回 + 部分更新语义', () => {
  it('① 只填了 zh → payload 只有 zh 一个键（另含 code），6 字段齐全', () => {
    const { code, translations } = toPayload({
      code: 'modern-minimal',
      translations: { zh: { name: '现代简约' } },
    });
    expect(code).toBe('modern-minimal');
    expect(Object.keys(translations)).toEqual(['zh']);
    // 上一行已钉住只有 zh 一个键
    expect(Object.keys(translations.zh!).sort()).toEqual([
      'description',
      'designFeatures',
      'name',
      'pricePositioning',
      'styleKeywords',
      'targetCustomers',
    ]);
    expect(translations.zh!.name).toBe('现代简约');
    expect(translations.zh!.styleKeywords).toBe('');
  });

  it('② 清空某语言主字段 → 该语言键仍在、主字段为空串（= 删该语言行）', () => {
    const form = toForm(entity);
    form.translations.ru = { name: '', description: '' };
    const { translations } = toPayload(form);
    expect('ru' in translations).toBe(true);
    expect(translations.ru![STYLE_PRIMARY_FIELD]).toBe('');
  });

  it('③ 未触碰的语言不进 payload', () => {
    const { translations } = toPayload(toForm(entity));
    expect(Object.keys(translations).sort()).toEqual(['en', 'zh']);
    for (const lang of ['ru', 'es', 'pt', 'ar', 'he', 'pl', 'sr', 'uk']) {
      expect(translations[lang]).toBeUndefined();
    }
  });

  it('④ 6 个字段的值都被折进 payload（含 4 个营销属性）', () => {
    const { translations } = toPayload(toForm(entity));
    expect(translations.zh).toEqual({
      name: '现代简约',
      description: '中文描述',
      styleKeywords: '简约',
      targetCustomers: '年轻家庭',
      pricePositioning: '中端',
      designFeatures: '无拉手',
    });
  });

  it('⑤ 反例：改用 pickTranslated 填表单会凭空多出 8 种语言', () => {
    const wrong: StyleForm = {};
    for (const lang of SUPPORTED_LANGS) {
      wrong[lang] = {
        name: pickTranslated(entity.translations, lang, 'name'),
        description: pickTranslated(entity.translations, lang, 'description'),
      };
    }
    expect(Object.keys(toPayload({ code: 'c', translations: wrong }).translations)).toHaveLength(10);
    expect(Object.keys(toPayload(toForm(entity)).translations)).toHaveLength(2);
  });
});

describe('normalizeCode：与后端 normalizeCode 一致（只去空白）', () => {
  it('去首尾空白', () => {
    expect(normalizeCode('  modern-minimal  ')).toBe('modern-minimal');
  });

  it('不改变大小写、不折叠内部字符（后端不做 slug 化）', () => {
    expect(normalizeCode('  Modern_Minimal  ')).toBe('Modern_Minimal');
    expect(normalizeCode('现代简约')).toBe('现代简约');
  });

  it('toPayload 归一化 code', () => {
    expect(toPayload({ code: '  modern-minimal  ', translations: {} }).code).toBe('modern-minimal');
  });
});

describe('validate：code 必填/限长，zh 名称必填，en 出现则不可清空', () => {
  it('code 为空 → 报错', () => {
    expect(validate({ code: '', translations: { zh: { name: '名' } } }).code).toBeTruthy();
  });

  it('code 超 50 字符 → 报错', () => {
    const longCode = 'x'.repeat(51);
    expect(validate({ code: longCode, translations: { zh: { name: '名' } } }).code).toBeTruthy();
    expect(validate({ code: 'x'.repeat(50), translations: { zh: { name: '名' } } }).code).toBeUndefined();
  });

  it('不校验字符集：含中文/下划线的 code 合法（后端不拒）', () => {
    expect(validate({ code: '现代_简约', translations: { zh: { name: '名' } } })).toEqual({});
    expect(validate({ code: 'knob_handle', translations: { zh: { name: '名' } } })).toEqual({});
  });

  it('zh 名称必填', () => {
    expect(
      validate({ code: 'c', translations: { zh: { name: '', description: '' } } })['zh.name'],
    ).toBeTruthy();
  });

  it('en 一旦出现就不可清空', () => {
    expect(
      validate({ code: 'c', translations: { zh: { name: '名' }, en: { name: '' } } })['en.name'],
    ).toContain('不可清空');
  });

  it('合法表单 → 无错误', () => {
    expect(validate({ code: 'modern-minimal', translations: { zh: { name: '现代简约' } } })).toEqual({});
  });
});
