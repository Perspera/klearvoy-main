/**
 * 产品「多语言表单模型」↔「`ProductCreateRequest` / `ProductUpdateRequest` 的 translations 片段」。
 *
 * 产品字段集：`name` + `description`（两种语言各有名称与描述）。
 * 机制（读取口径、提交语义、校验）见 `lib/translation-form.ts`——本模块只声明"产品有哪些字段、
 * 哪个是主字段、创建时哪些语言必填"。
 */

import type { Schemas } from './contract';
import { SUPPORTED_LANGS } from './lang';
import type { Translations } from './translations';
import {
  readForm,
  validatePrimary,
  type TranslationFieldSpec,
  type TranslationForm,
} from './translation-form';

type ProductTranslationRequest = Schemas['ProductTranslationRequest'];

/** 产品可翻译字段（顺序即面板渲染顺序）。 */
export const PRODUCT_FIELDS: readonly TranslationFieldSpec[] = [
  { key: 'name', label: '名称', control: 'input' },
  { key: 'description', label: '描述', control: 'textarea' },
];

/** 主字段：为空 = 删除该语言行（zh/en 除外）。 */
export const PRODUCT_PRIMARY_FIELD = 'name';

/** 产品译文表单模型（语言码 → { name, description }）。 */
export type ProductForm = TranslationForm;

/** 从产品实体（或 null=新建）读入表单模型。**数据口径**，见 `readForm`。 */
export function toForm(product?: { translations?: Translations } | null): ProductForm {
  return readForm(product?.translations, SUPPORTED_LANGS, PRODUCT_FIELDS);
}

/** 折回请求体片段：`{ translations }`（可直接展开进 `ProductCreateRequest` / `ProductUpdateRequest`）。 */
export function toPayload(form: ProductForm): {
  translations: Record<string, ProductTranslationRequest>;
} {
  const translations: Record<string, ProductTranslationRequest> = {};
  for (const [lang, fields] of Object.entries(form)) {
    translations[lang] = { name: fields.name ?? '', description: fields.description ?? '' };
  }
  return { translations };
}

/**
 * 校验：后端创建产品要求 `zh` **与** `en` 名称都非空（延续旧 `nameCn`/`nameEn` 的 `@NotBlank`
 * 不变量），更新时已出现的 `zh`/`en` 不可清空。
 */
export function validate(form: ProductForm): Record<string, string> {
  return validatePrimary(
    form,
    PRODUCT_PRIMARY_FIELD,
    { zh: '请输入中文名称', en: '请输入英文名称' },
    ['en'],
  );
}
