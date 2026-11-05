import { describe, expect, it } from 'vitest';
import { SUPPORTED_LANGS } from './lang';
import { pickTranslated, type Translations } from './translations';
import {
  NO_TAXONOMY_ID,
  PRODUCT_PRIMARY_FIELD,
  alignMaterialSelection,
  emptyVariantRow,
  materialSelectionAfterPrimaryChange,
  materialSelectionAfterToggle,
  normalizeCodeList,
  normalizeDimensions,
  normalizeVariants,
  primaryMaterialCodes,
  toDimensionNumber,
  toForm,
  toPayload,
  validate,
  validateInstallMethodCodes,
  validateScalarLengths,
  validateVariants,
  type ProductForm,
  type ProductVariantFormRow,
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
    // 上一行已钉住语言集合，zh 必然存在
    expect(form.zh!.name).toBe('阻尼铰链');
    expect(form.zh!.description).toBe('中文描述');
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
    expect(translations.ru![PRODUCT_PRIMARY_FIELD]).toBe('');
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

  it('名称 200、描述 16383 通过；再多一个字报错，原文不截断', () => {
    const name = '名'.repeat(201);
    const description = '描'.repeat(16_384);
    const form: ProductForm = {
      zh: { name, description },
      en: { name: 'Name', description: '' },
    };
    expect(validate(form)).toMatchObject({
      'zh.name': '名称长度不能超过200',
      'zh.description': '描述长度不能超过16383',
    });
    expect(form.zh!.name).toBe(name);
    expect(form.zh!.description).toBe(description);
    expect(validate({
      zh: { name: '名'.repeat(200), description: '描'.repeat(16_383) },
      en: { name: 'Name', description: '' },
    })).toEqual({});
  });
});

/**
 * T05 新维度（尚宏堂型号 / 类目 / 风格系列 / 材质多对多 / 表面处理多对多 / 变体）的表单归一。
 *
 * 这里锁的是四条**静默**错误：
 * ① 用户点了「加一行」没填 → 被当成"一个没有规格的变体"提交；
 * ② 变体 `sizeText` 重复 → 撞 `(product_id, size_text)` 唯一键，后端 500；
 * ③ 材质/表面处理 code 重复或带空白 → 撞 `(product_id, material_id)` 唯一键，后端 500；
 * ④ 空串当 0：把"没填尺寸"与"尺寸真的是 0"混成一种，下游再也分不开。
 */
describe('product-form-mapping · T05 新维度', () => {
  const variant = (patch: Partial<ProductVariantFormRow>): ProductVariantFormRow => ({
    ...emptyVariantRow(),
    ...patch,
  });

  it('emptyVariantRow：新行只有空的规格 + 非默认（默认变体必须由用户显式勾选）', () => {
    expect(emptyVariantRow()).toEqual({ sizeText: '', isDefault: false });
  });

  it('normalizeVariants：丢掉"点了加一行但没填"的空行，并重排 sortOrder', () => {
    const rows = [
      variant({ sizeText: '2.4M', isDefault: true }),
      emptyVariantRow(), // 用户点了「加一行」没填
      variant({ sizeText: ' 199*52*13MM ' }), // 前后空白要 trim
    ];
    expect(normalizeVariants(rows)).toEqual([
      { variantCode: undefined, sizeText: '2.4M', lengthMm: undefined, widthMm: undefined, heightMm: undefined, thicknessMm: undefined, installMethodCode: undefined, isDefault: true, sortOrder: 0 },
      { variantCode: undefined, sizeText: '199*52*13MM', lengthMm: undefined, widthMm: undefined, heightMm: undefined, thicknessMm: undefined, installMethodCode: undefined, isDefault: false, sortOrder: 1 },
    ]);
  });

  it('normalizeVariants：一行都不剩 → null（调用方据此**省略** variants 键，而不是发空数组）', () => {
    // 空数组会被后端 400 拒绝（实体不变量"每产品至少 1 个变体"），
    // 所以"没有变体"必须以"键不出现"表达。
    expect(normalizeVariants([])).toBeNull();
    expect(normalizeVariants([emptyVariantRow(), emptyVariantRow()])).toBeNull();
  });

  it('normalizeVariants：整表最多一个默认变体（保留第一个被勾选的，其余降级）', () => {
    const rows = [
      variant({ sizeText: 'A', isDefault: true }),
      variant({ sizeText: 'B', isDefault: true }),
    ];
    const normalized = normalizeVariants(rows);
    expect(normalized?.map(r => r.isDefault)).toEqual([true, false]);
  });

  it('validateVariants：非空行缺规格 → 报错；全空行**不算**错（否则每次点「加一行」都立刻飘红）', () => {
    const rows = [
      variant({ lengthMm: 100 }), // 填了尺寸但没填规格原文 → 错
      emptyVariantRow(), // 全空 → 不算错
    ];
    expect(validateVariants(rows)).toMatchObject({
      'variants.0.sizeText': expect.any(String),
    });
    expect(validateVariants([emptyVariantRow()])).toEqual({});
  });

  it('validateInstallMethodCodes：产品级与变体共用同一句失效文案；空变体是沿用，不算失效', () => {
    const rows = [
      variant({ sizeText: '2.4M', installMethodCode: '' }),
      variant({ sizeText: '3M', installMethodCode: 'GONE' }),
    ];
    const errors = validateInstallMethodCodes('OLD', rows, ['LM', 'SM']);
    expect(errors.installationMethod).toBe('安装方式「OLD」已失效，请重新选择');
    expect(errors['variants.1.installMethodCode']).toBe('安装方式「GONE」已失效，请重新选择');
    expect(errors['variants.0.installMethodCode']).toBeUndefined();
    expect(validateInstallMethodCodes('LM', rows, ['LM'])).toEqual({
      'variants.1.installMethodCode': '安装方式「GONE」已失效，请重新选择',
    });
    expect(validateInstallMethodCodes('  ', [emptyVariantRow()], ['LM'])).toEqual({});
  });

  it('validateVariants：勾了多个默认变体 → 报错', () => {
    const rows = [variant({ sizeText: 'A', isDefault: true }), variant({ sizeText: 'B', isDefault: true })];
    expect(validateVariants(rows)).toMatchObject({ 'variants.default': expect.any(String) });
  });

  it('normalizeCodeList：去空白项、去重、保序（重复 code 会撞 (product_id, material_id) 唯一键）', () => {
    expect(normalizeCodeList(['zinc', ' zinc ', '', '   ', 'steel', 'zinc'])).toEqual(['zinc', 'steel']);
    expect(normalizeCodeList(undefined)).toEqual([]);
    expect(normalizeCodeList([])).toEqual([]);
  });

  it('toDimensionNumber：空串 → undefined（**不是 0**：0 是合法尺寸，混同后分不开）', () => {
    expect(toDimensionNumber('')).toBeUndefined();
    expect(toDimensionNumber('   ')).toBeUndefined();
    expect(toDimensionNumber('0')).toBe(0);
    expect(toDimensionNumber('12.5')).toBe(12.5);
    expect(toDimensionNumber('abc')).toBeUndefined();
  });

  it('toDimensionNumber：绕过 min 的负数、超上限和多余小数原样保留，不截断', () => {
    expect(toDimensionNumber('-1.5')).toBe(-1.5);
    expect(toDimensionNumber('99999999.99')).toBe(99999999.99);
    expect(toDimensionNumber('100000000')).toBe(100000000);
    expect(toDimensionNumber('1.234')).toBe(1.234);
  });

  it('normalizeDimensions：整体清洗，未选择的类目/风格系列落成 0 哨兵（与后端 0=清除 对齐）', () => {
    const normalized = normalizeDimensions({
      shtModel: '  Q-139  ',
      categoryId: undefined,
      styleId: 7,
      materialCodes: ['zinc', 'zinc', ''],
      finishCodes: undefined,
      variants: [variant({ sizeText: '2.4M' })],
    });
    expect(normalized.shtModel).toBe('Q-139');
    expect(normalized.categoryId).toBe(NO_TAXONOMY_ID);
    expect(normalized.categoryId).toBe(0);
    expect(normalized.styleId).toBe(7);
    expect(normalized.materialCodes).toEqual(['zinc']);
    expect(normalized.finishCodes).toEqual([]);
    expect(normalized.variants).toHaveLength(1);
  });

  it('normalizeDimensions：变体全空 → 空数组（页面据此省略 variants 键）', () => {
    expect(normalizeDimensions({ variants: [emptyVariantRow()] }).variants).toEqual([]);
  });

  it('只填必填下拉、多选为空 → materialCodes 并进该 code（公开筛选只认这个列表）', () => {
    expect(primaryMaterialCodes([], 'zinc')).toEqual(['zinc']);
    expect(primaryMaterialCodes(undefined, '  zinc  ')).toEqual(['zinc']);
    expect(primaryMaterialCodes(['  ', ''], 'steel')).toEqual(['steel']);
    expect(normalizeDimensions({ materialCodes: [], material: 'zinc' }).materialCodes).toEqual(['zinc']);
  });

  it('多选已有 code 时不把下拉再插进去', () => {
    expect(primaryMaterialCodes(['steel', 'brass'], 'zinc')).toEqual(['steel', 'brass']);
    expect(primaryMaterialCodes(['zinc'], '')).toEqual(['zinc']);
    expect(primaryMaterialCodes([], '   ')).toEqual([]);
  });

  it('打开表单：下拉有值、多选为空 → 芯片与星号对齐到同一条', () => {
    expect(alignMaterialSelection({ material: 'zinc', materialCodes: [] })).toEqual({
      material: 'zinc',
      materialCodes: ['zinc'],
    });
  });

  it('打开表单：多选非空 → 下拉改成第一条（公开 material 取关联表首项）', () => {
    expect(alignMaterialSelection({ material: 'legacy', materialCodes: ['steel', 'zinc'] })).toEqual({
      material: 'steel',
      materialCodes: ['steel', 'zinc'],
    });
  });

  it('改下拉：空多选变成这一条；已有其它材质时新 code 放最前并拿掉旧主材质', () => {
    expect(materialSelectionAfterPrimaryChange([], '', 'zinc')).toEqual({
      material: 'zinc',
      materialCodes: ['zinc'],
    });
    expect(materialSelectionAfterPrimaryChange(['zinc', 'steel'], 'zinc', 'brass')).toEqual({
      material: 'brass',
      materialCodes: ['brass', 'steel'],
    });
  });

  it('清空下拉：去掉主材质；还剩芯片时下拉改指新的第一条', () => {
    expect(materialSelectionAfterPrimaryChange(['zinc'], 'zinc', '')).toEqual({
      material: '',
      materialCodes: [],
    });
    expect(materialSelectionAfterPrimaryChange(['zinc', 'steel'], 'zinc', '')).toEqual({
      material: 'steel',
      materialCodes: ['steel'],
    });
  });

  it('标量超长报错，原文留在模型里', () => {
    const companyCode = 'C'.repeat(51);
    const shtModel = 'S'.repeat(51);
    const subtype = 'T'.repeat(51);
    const sizeText = 'X'.repeat(201);
    const variantCode = 'V'.repeat(81);
    const data = {
      companyCode,
      shtModel,
      subtype,
      variants: [{ ...emptyVariantRow(), sizeText, variantCode }],
    };
    expect(validateScalarLengths(data)).toEqual({
      companyCode: '产品编码长度不能超过50',
      shtModel: '尚宏堂型号长度不能超过50',
      subtype: '子类型长度不能超过50',
      'variants.0.sizeText': '规格原文长度不能超过200',
      'variants.0.variantCode': '变体编码长度不能超过80',
    });
    expect(data.companyCode).toBe(companyCode);
    expect(data.variants[0]!.sizeText).toBe(sizeText);
    expect(data.variants[0]!.variantCode).toBe(variantCode);
    expect(validateScalarLengths({
      companyCode: 'C'.repeat(50),
      shtModel: 'S'.repeat(50),
      subtype: '',
      variants: [{ ...emptyVariantRow(), sizeText: 'X'.repeat(200), variantCode: 'V'.repeat(80) }],
    })).toEqual({});
  });

  it('点芯片：下拉跟着第一条；取消最后一颗则下拉清空', () => {
    expect(materialSelectionAfterToggle(['zinc'], 'steel')).toEqual({
      material: 'zinc',
      materialCodes: ['zinc', 'steel'],
    });
    expect(materialSelectionAfterToggle(['zinc', 'steel'], 'zinc')).toEqual({
      material: 'steel',
      materialCodes: ['steel'],
    });
    expect(materialSelectionAfterToggle(['zinc'], 'zinc')).toEqual({
      material: '',
      materialCodes: [],
    });
  });
});
