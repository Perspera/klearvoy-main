import { describe, expect, it } from 'vitest';
import { SUPPORTED_LANGS } from './lang';
import { pickTranslated, type Translations } from './translations';
import {
  SERIES_PRIMARY_FIELD,
  isValidSlug,
  normalizeSlug,
  toForm,
  toPayload,
  validate,
  type SeriesForm,
} from './series-form-mapping';

/**
 * 系列「表单模型 ↔ 请求体」映射（比其它三实体多一个 `slug`）。
 *
 * slug 的口径必须与后端 `SeriesService.normalizeSlug` 一致：只允许 `[a-z0-9-]`，
 * 含其它字符（中文、下划线…）一律拒绝——后端已从"静默折叠"改为"响亮拒绝"，
 * 前端提前拦下才能给出可读文案。
 */

const entity: { slug: string; translations: Translations } = {
  slug: 'one-bar',
  translations: {
    zh: { name: '一条杠系列', description: '中文描述', reviewStatus: 'reviewed' },
    en: { name: 'One-Bar Series', description: 'EN desc', reviewStatus: 'reviewed' },
  },
};

describe('series-form-mapping', () => {
  it('toForm：带 slug + 数据口径的语言', () => {
    const form = toForm(entity);
    expect(form.slug).toBe('one-bar');
    expect(Object.keys(form.translations).sort()).toEqual(['en', 'zh']);
    expect(form.translations.zh!.name).toBe('一条杠系列');
  });

  it('toForm(null)：新建时 slug 为空、译文模型为空（不触碰任何语言）', () => {
    expect(toForm(null)).toEqual({
      slug: '',
      translations: {},
    });
  });

  it('① 只填了 zh → payload 只有 zh 一个键（另含 slug）', () => {
    const { slug, translations } = toPayload({
      slug: 'one-bar',
      translations: { zh: { name: '一条杠系列', description: '' } },
    });
    expect(slug).toBe('one-bar');
    expect(Object.keys(translations)).toEqual(['zh']);
  });

  it('② 清空某语言主字段 → 该语言键仍在、主字段为空串（= 删该语言行）', () => {
    const form = toForm(entity);
    form.translations.ru = { name: '', description: '' };
    const { translations } = toPayload(form);
    expect('ru' in translations).toBe(true);
    expect(translations.ru![SERIES_PRIMARY_FIELD]).toBe('');
  });

  it('③ 未触碰的语言不进 payload', () => {
    const { translations } = toPayload(toForm(entity));
    expect(Object.keys(translations).sort()).toEqual(['en', 'zh']);
    for (const lang of ['ru', 'es', 'pt', 'ar', 'he', 'pl', 'sr', 'uk']) {
      expect(translations[lang]).toBeUndefined();
    }
  });

  it('④ 反例：改用 pickTranslated 填表单会凭空多出 8 种语言', () => {
    const wrong: SeriesForm = {};
    for (const lang of SUPPORTED_LANGS) {
      wrong[lang] = {
        name: pickTranslated(entity.translations, lang, 'name'),
        description: pickTranslated(entity.translations, lang, 'description'),
      };
    }
    expect(Object.keys(toPayload({ slug: 'one-bar', translations: wrong }).translations)).toHaveLength(10);
    expect(Object.keys(toPayload(toForm(entity)).translations)).toHaveLength(2);
  });

  it('toPayload 归一化 slug：去空白 + 转小写（与后端一致）', () => {
    expect(normalizeSlug('  One-Bar  ')).toBe('one-bar');
    expect(toPayload({ slug: '  One-Bar  ', translations: {} }).slug).toBe('one-bar');
  });

  it('isValidSlug：只接受 [a-z0-9-]', () => {
    expect(isValidSlug('one-bar')).toBe(true);
    expect(isValidSlug('One-Bar')).toBe(true); // 归一化后合法
    expect(isValidSlug('1条形')).toBe(false);
    expect(isValidSlug('knob_handle')).toBe(false);
    expect(isValidSlug('')).toBe(false);
  });

  it('validate：slug 必填、只允许 [a-z0-9-]，zh 名称必填，en 出现则不可清空', () => {
    expect(validate({ slug: '', translations: { zh: { name: '名', description: '' } } }).slug).toBeTruthy();
    expect(
      validate({ slug: '1条形', translations: { zh: { name: '名', description: '' } } }).slug,
    ).toBeTruthy();
    expect(
      validate({ slug: 'one-bar', translations: { zh: { name: '', description: '' } } })['zh.name'],
    ).toBeTruthy();
    expect(
      validate({ slug: 'one-bar', translations: { zh: { name: '名' }, en: { name: '' } } })['en.name'],
    ).toContain('不可清空');
    expect(validate({ slug: 'one-bar', translations: { zh: { name: '名' } } })).toEqual({});
  });
});
