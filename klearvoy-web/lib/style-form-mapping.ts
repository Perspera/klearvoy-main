/**
 * 风格系列「多语言表单模型」↔「`TaxonomyDictRequest`（`code` + `translations` 部分）」。
 *
 * 风格系列（`product_styles`，与结构系列 `series` 正交）字段集：
 * `name` + `description` + 4 个营销属性（`styleKeywords` / `targetCustomers` /
 * `pricePositioning` / `designFeatures`），**外加 `code`**（语言无关的唯一键，由运营手填）。
 * 机制见 `lib/translation-form.ts`。
 *
 * ## 与结构系列（`series-form-mapping.ts`）的两处刻意差异
 *
 * 1. **唯一键是 `code` 而不是 `slug`**，且**校验口径不同**：结构系列的 `slug` 后端
 *    `SeriesService.normalizeSlug` 只允许 `[a-z0-9-]`（响亮拒绝其它字符）；而风格系列的
 *    `code` 后端 `normalizeCode` **只做 trim、不限制字符集**，仅由 DTO 的 `@Size(max=50)`
 *    拦长度。故这里**不做**字符集校验，只校验非空与长度——多写一条字符集校验会把
 *    "合法但含中文/下划线"的编码错误地拦下（后端并不拒）。
 * 2. **多 4 个营销属性字段**（结构系列只有 name/description）。
 *
 * 类目（`product_categories`）/ 表面处理（`surface_finishes`）只有 `name` 一个可翻译字段，
 * 直接复用 `TranslationsPanel` 的单字段规格，**不另立 mapping 模块**（见字典页）。
 */

import type { Schemas } from './contract';
import { SUPPORTED_LANGS } from './lang';
import type { Translations } from './translations';
import {
  readForm,
  validateFieldLengths,
  validatePrimary,
  type TranslationFieldSpec,
  type TranslationForm,
} from './translation-form';

type TaxonomyTranslationRequest = Schemas['TaxonomyTranslationRequest'];

/** 风格系列可翻译字段（顺序即面板渲染顺序）。 */
export const STYLE_FIELDS: readonly TranslationFieldSpec[] = [
  { key: 'name', label: '名称', control: 'input', maxLength: 100 },
  { key: 'description', label: '描述', control: 'textarea', maxLength: 500 },
  { key: 'styleKeywords', label: '风格关键词', control: 'input', maxLength: 255 },
  { key: 'targetCustomers', label: '目标客户', control: 'input', maxLength: 255 },
  { key: 'pricePositioning', label: '价格定位', control: 'input', maxLength: 100 },
  { key: 'designFeatures', label: '设计特征', control: 'textarea', maxLength: 500 },
];

/** 主字段：为空 = 删除该语言行（zh/en 除外）。 */
export const STYLE_PRIMARY_FIELD = 'name';

/** 风格系列译文表单模型（语言码 → { name, description, styleKeywords, targetCustomers, pricePositioning, designFeatures }）。 */
export type StyleForm = TranslationForm;

/** 风格系列完整表单模型：code + 译文。 */
export interface StyleFormModel {
  code: string;
  translations: StyleForm;
}

/** 从风格系列实体（或 null=新建）读入表单模型。 */
export function toForm(
  style?: { code?: string | null; translations?: Translations } | null,
): StyleFormModel {
  return {
    code: style?.code ?? '',
    translations: readForm(style?.translations, SUPPORTED_LANGS, STYLE_FIELDS),
  };
}

/** code 归一化（与后端 `normalizeCode` 一致）：去空白。 */
export function normalizeCode(code: string): string {
  return code.trim();
}

/**
 * 折回请求体：`{ code, translations }`。
 *
 * `translations` 的每个语言条目都补齐 6 个字段（缺键补空串）——后端 `TaxonomyTranslationRequest`
 * 里 4 个营销属性可空，"不出现"与"空串"对它俩等价；但补齐能保证 payload 形状稳定、便于比对。
 * 注意 **主字段留空 = 删除该语言行**（`zh`/`en` 除外，后端 400），语义见 `translation-form.ts`。
 */
export function toPayload(form: StyleFormModel): {
  code: string;
  translations: Record<string, TaxonomyTranslationRequest>;
} {
  const translations: Record<string, TaxonomyTranslationRequest> = {};
  for (const [lang, fields] of Object.entries(form.translations)) {
    translations[lang] = {
      name: fields.name ?? '',
      description: fields.description ?? '',
      styleKeywords: fields.styleKeywords ?? '',
      targetCustomers: fields.targetCustomers ?? '',
      pricePositioning: fields.pricePositioning ?? '',
      designFeatures: fields.designFeatures ?? '',
    };
  }
  return { code: normalizeCode(form.code), translations };
}

/**
 * 校验：`code` 必填且不超过 50（后端 `@Size(max=50)`）；`zh` 名称必填（后端只要求 zh，
 * 英文可选）；已出现的 `zh`/`en` 不可清空。**不校验字符集**（后端 `normalizeCode` 不限制）。
 */
export function validate(form: StyleFormModel): Record<string, string> {
  const errors: Record<string, string> = {};
  const code = form.code.trim();
  if (code === '') {
    errors.code = '请输入编码（语言无关的唯一键）';
  } else if (code.length > 50) {
    errors.code = '编码长度不能超过 50';
  }
  const translationErrors = validatePrimary(
    form.translations,
    STYLE_PRIMARY_FIELD,
    { zh: '请输入中文名称', en: '请输入英文名称' },
  );
  return {
    ...errors,
    ...translationErrors,
    ...validateFieldLengths(form.translations, STYLE_FIELDS),
  };
}
