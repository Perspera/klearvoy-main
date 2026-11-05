/**
 * 案例「多语言表单模型」↔「`CaseRequest` 的 translations 片段」。
 *
 * 案例字段集：`title` + `description`。机制见 `lib/translation-form.ts`。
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

type CaseTranslationRequest = Schemas['CaseTranslationRequest'];

/** 案例可翻译字段（顺序即面板渲染顺序）。 */
export const CASE_FIELDS: readonly TranslationFieldSpec[] = [
  { key: 'title', label: '标题', control: 'input', maxLength: 200 },
  { key: 'description', label: '描述', control: 'textarea', maxLength: 2000 },
];

/** 主字段：为空 = 删除该语言行（zh/en 除外）。 */
export const CASE_PRIMARY_FIELD = 'title';

/** 案例译文表单模型（语言码 → { title, description }）。 */
export type CaseForm = TranslationForm;

/** 从案例实体（或 null=新建）读入表单模型。 */
export function toForm(caseItem?: { translations?: Translations } | null): CaseForm {
  return readForm(caseItem?.translations, SUPPORTED_LANGS, CASE_FIELDS);
}

/** 折回请求体片段：`{ translations }`。 */
export function toPayload(form: CaseForm): {
  translations: Record<string, CaseTranslationRequest>;
} {
  const translations: Record<string, CaseTranslationRequest> = {};
  for (const [lang, fields] of Object.entries(form)) {
    translations[lang] = {
      title: fields.title ?? '',
      description: fields.description ?? '',
    };
  }
  return { translations };
}

/** 校验：`zh` 标题必填；已出现的 `zh`/`en` 不可清空。 */
export function validate(form: CaseForm): Record<string, string> {
  return {
    ...validatePrimary(form, CASE_PRIMARY_FIELD, {
      zh: '请输入中文标题',
      en: '请输入英文标题',
    }),
    ...validateFieldLengths(form, CASE_FIELDS),
  };
}
